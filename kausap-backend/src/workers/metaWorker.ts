import { Worker, Job } from "bullmq";
import { redisConnection } from "../queues/messageQueue.js";
import { prisma } from "../lib/prisma.js";
import { retrieveRelevantContext } from "../lib/retrieval.js";
import { generateChatbotReply } from "../lib/ai.js";
import { sendMetaMessage, getUserProfile } from "../lib/meta.js";
import { decryptSecret } from "../lib/secrets.js";
import { nextSessionState } from "../lib/handoff.js";
import { emitToPageAndWorkspace } from "../lib/socket.js";
import { consumeAiMessage, refundAiMessage, PLAN_CONFIG } from "../lib/limits.js";

export interface MetaMessageJob {
  pageId: string;
  senderPsid: string;
  messageId: string;
  text: string;
  attachmentUrl?: string | null;
}

export async function processMetaMessageJob(job: Job<MetaMessageJob>) {
  const { pageId, senderPsid, messageId, text, attachmentUrl } = job.data;

  // Quota is taken before generating; it is given back if the customer never
  // got a reply, so BullMQ retries don't burn it.
  let workspaceIdForRefund: string | null = null;
  let replySent = false;

  try {
    const page = await prisma.connectedPage.findUnique({
      where: { pageId },
      include: { workspace: true },
    });

    if (!page) {
      console.warn(`[Worker] ConnectedPage not found for Meta Page ID: ${pageId}`);
      return;
    }

    const workspace = page.workspace;

    let session = await prisma.chatSession.findUnique({
      where: {
        pageId_psid: {
          pageId: page.id,
          psid: senderPsid,
        },
      },
    });

    if (!session) {
      const profile = await getUserProfile(decryptSecret(page.accessToken), senderPsid);
      const fullName = profile
        ? [profile.first_name, profile.last_name].filter(Boolean).join(" ")
        : null;

      try {
        session = await prisma.chatSession.create({
          data: {
            workspaceId: page.workspaceId,
            pageId: page.id,
            psid: senderPsid,
            name: fullName || null,
            profilePic: profile?.profile_pic || null,
          },
        });
      } catch (createErr: any) {
        if (createErr?.code !== "P2002") throw createErr;
        session = await prisma.chatSession.findUnique({
          where: { pageId_psid: { pageId: page.id, psid: senderPsid } },
        });
        if (!session) throw createErr;
      }
    }

      // Idempotency: look up by Meta's message id instead of gating on it.
      // If this exact event was already recorded (e.g. a retry after a
      // later step failed), reuse the existing row instead of erroring on
      // the unique constraint — but keep going, since a prior attempt may
      // have failed before actually generating/sending a reply. Returning
      // early here would silently drop the customer's message forever on
      // every retry once it's been recorded once.
      let userMessage = await prisma.message.findUnique({
        where: { mid: messageId },
      });

      if (!userMessage) {
        // 1. Save and broadcast incoming message to the Live Inbox
        userMessage = await prisma.message.create({
          data: {
            sessionId: session.id,
            mid: messageId,
            sender: "USER",
            text,
            attachmentUrl: attachmentUrl || null,
          },
        });

        const messagePayload = {
          sessionId: session.id,
          pageId: page.pageId,
          message: userMessage,
        };

        emitToPageAndWorkspace(page.pageId, page.workspaceId, "message_received", messagePayload);
      }

      // If the Agent is turned OFF globally, do not generate automated replies
      if (!workspace.agentEnabled) {
        return;
      }

      // 2. If a human agent has manually taken over this conversation
      // (see inbox.ts's /takeover route), don't let the bot reply —
      // automatic trigger-word handoff detection has been removed.
      if (session.status === "HUMAN_HANDOFF") {
        return;
      }

      // 3. Nothing for the bot to respond to — an image-only message with
      // no caption. It's already saved and broadcast to the live inbox
      // above (step 1) for a human to see and reply to; the AI doesn't
      // look at image content, so there's no reason to spend quota here.
      if (!text.trim()) {
        return;
      }

      // Meta re-delivered an event we already answered: don't reply twice.
      // (A retry after a failed attempt finds no bot row, so it still replies.)
      const botMid = `bot:${messageId}`;
      if (await prisma.message.findUnique({ where: { mid: botMid }, select: { id: true } })) {
        return;
      }

      // 4. Check quota limits
      const { allowed, plan } = await consumeAiMessage(page.workspaceId);
      if (!allowed) {
        await prisma.chatSession.update({
          where: { id: session.id },
          data: { status: "HUMAN_HANDOFF" },
        });

        const statusPayload = {
          sessionId: session.id,
          pageId: page.pageId,
          status: "HUMAN_HANDOFF",
        };
        emitToPageAndWorkspace(page.pageId, page.workspaceId, "session_updated", statusPayload);
        return;
      }
      workspaceIdForRefund = page.workspaceId;

      // 5. Retrieve conversation history & generate AI reply
      const rawHistory = await prisma.message.findMany({
        where: { sessionId: session.id },
        orderBy: { createdAt: "desc" },
        take: 6,
      });

      const chatHistory = rawHistory.reverse().map((msg) => ({
        role: msg.sender === "USER" ? ("user" as const) : ("model" as const),
        text: msg.text,
      }));

      let fileContext = "";
      try {
        fileContext = await retrieveRelevantContext(page.workspaceId, text);
      } catch (e) {
        console.error("Retrieval context failed, falling back to empty:", e);
      }

      const assignedModel = PLAN_CONFIG[plan].model;
      const combinedPersona = [page.personaPrompt, workspace.agentInstructions]
        .filter(Boolean)
        .join("\n\n");

      const { reply: aiReply, action } = await generateChatbotReply({
        model: assignedModel,
        agentName: workspace.agentName,
        personaPrompt: combinedPersona || undefined,
        language: workspace.agentLanguage,
        tone: workspace.agentTone,
        answerLength: workspace.agentAnswerLength,
        fileContext,
        chatHistory,
        incomingMessage: text,
        handoff: { enabled: workspace.agentHandoffEnabled, offered: session.handoffOffered },
      });

      // 5. Send outbound response to Meta
      await sendMetaMessage({
        pageAccessToken: decryptSecret(page.accessToken),
        recipientPsid: senderPsid,
        text: aiReply,
      });
      replySent = true;

      // The customer already has the reply. A failure below must not throw,
      // or the retry would send it a second time.
      let botResponse;
      try {
        botResponse = await prisma.message.create({
          data: {
            sessionId: session.id,
            mid: botMid,
            sender: "BOT",
            text: aiReply,
          },
        });

        const next = nextSessionState(session, action);
        await prisma.chatSession.update({
          where: { id: session.id },
          data: { lastActivity: new Date(), ...next },
        });

        // The customer said yes to "connect you to a person?": the inbox flips
        // to HUMAN_HANDOFF, the same event a manual takeover sends.
        if (next.status !== session.status) {
          emitToPageAndWorkspace(page.pageId, page.workspaceId, "session_updated", {
            sessionId: session.id,
            pageId: page.pageId,
            status: next.status,
          });
        }
      } catch (saveErr) {
        console.error(`[Worker] Reply sent but not saved for message ${messageId}:`, saveErr);
        return;
      }

      const botPayload = {
        sessionId: session.id,
        pageId: page.pageId,
        message: botResponse,
      };
      emitToPageAndWorkspace(page.pageId, page.workspaceId, "message_received", botPayload);
    } catch (err: any) {
      if (workspaceIdForRefund && !replySent) {
        await refundAiMessage(workspaceIdForRefund).catch((e) =>
          console.error("[Worker] Failed to refund AI message:", e),
        );
      }
      console.error(`[Worker Error] Job ${job.id} failed:`, err?.message || err);
      // Rethrow: swallowing this would make BullMQ treat a failed job as
      // successful, silently disabling the attempts/backoff config in
      // messageQueue.ts. A customer's message would go permanently
      // unanswered with no retry and no alert.
      throw err;
    }
}

export const metaWorker = new Worker<MetaMessageJob>(
  "meta-messages",
  processMetaMessageJob,
  { connection: redisConnection, concurrency: 5 },
);
