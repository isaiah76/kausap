// Hand-written from the backend routes.
// shortcut: not generated or checked at runtime, so these can drift from
// kausap-backend; add zod schemas (or generated types) if that starts to bite.

export type WorkspaceRole = "OWNER" | "MEMBER";
export type PlanName = "STARTER" | "PRO";
export type ChatStatus = "BOT_ACTIVE" | "HUMAN_HANDOFF";
export type SenderType = "USER" | "BOT" | "HUMAN_AGENT";
export type DocumentSource = "FILE" | "URL" | "SHEET";

export interface User {
  id: string;
  name: string;
  email: string;
  workspaceId: string;
  role: WorkspaceRole;
  facebookId: string | null;
  hasPassword: boolean;
  emailVerified: boolean;
}

export interface Usage {
  plan: PlanName;
  planName: string;
  isPro: boolean;
  daysRemaining: number;
  messagesUsed: number;
  messageLimit: number;
  cycleStartDate: string;
  proExpiresAt: string | null;
  paymentsEnabled: boolean;
}

export interface AgentProfile {
  name: string;
  isEnabled: boolean;
  instructions: string | null;
  language: string;
  tone: string;
  answerLength: string;
  handoffEnabled: boolean;
}

export interface DocumentRow {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  sourceType: DocumentSource;
  sourceUrl: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface DocumentDetail extends Omit<DocumentRow, "sourceUrl" | "lastSyncedAt"> {
  content: string;
}

export interface ConnectedPage {
  id: string;
  workspaceId: string;
  platform: "FACEBOOK" | "INSTAGRAM";
  pageId: string;
  pageName: string;
  personaPrompt: string | null;
  createdAt: string;
}

export interface Message {
  id: string;
  sessionId: string;
  mid: string | null;
  sender: SenderType;
  text: string;
  attachmentUrl: string | null;
  createdAt: string;
  /** Client only: an optimistic message that has not been confirmed yet. */
  pending?: boolean;
  /** Client only: the send failed. */
  failed?: boolean;
}

export interface SessionPage {
  pageName: string;
  pageId: string;
  platform: "FACEBOOK" | "INSTAGRAM";
}

export interface Session {
  id: string;
  workspaceId: string;
  pageId: string;
  psid: string;
  name: string | null;
  profilePic: string | null;
  status: ChatStatus;
  handoffOffered: boolean;
  lastActivity: string;
  page: SessionPage;
  /** The list endpoint includes only the latest message. */
  messages: Message[];
}

export interface SessionWithMessages extends Omit<Session, "page"> {
  page: ConnectedPage;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  createdAt: string;
}

export interface Invite {
  id: string;
  email: string;
  role: WorkspaceRole;
  createdAt: string;
  expiresAt: string;
}
