import crypto from "crypto";
import { prisma } from "./prisma.js";
import { encryptSecret } from "./secrets.js";

export const cleanToken = (token: string) => token.trim().replace(/^["']|["']$/g, "");

interface SendMetaMessageOptions {
  pageAccessToken: string;
  recipientPsid: string;
  text?: string;
  imageUrl?: string;
}

/**
 * Exchanges a short-lived Facebook user token (~1-2 hrs) for a long-lived user token (~60 days).
 * Page tokens retrieved with a long-lived user token do not expire.
 */
export async function exchangeForLongLivedToken(shortLivedToken: string): Promise<string> {
  const cleanShortToken = cleanToken(shortLivedToken);
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();

  if (!appId || !appSecret) {
    console.warn("⚠️ META_APP_ID or META_APP_SECRET missing. Using short-lived token.");
    return cleanShortToken;
  }

  try {
    const url = `https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${encodeURIComponent(
      cleanShortToken,
    )}`;

    const response = await fetch(url);
    const data = await response.json();

    if (data.access_token) {
      return data.access_token;
    }
    console.warn("⚠️ Failed to exchange for long-lived token, falling back:", data);
    return cleanShortToken;
  } catch (err) {
    console.error("Error exchanging Meta token:", err);
    return cleanShortToken;
  }
}

export async function sendMetaMessage({
  pageAccessToken,
  recipientPsid,
  text,
  imageUrl,
}: SendMetaMessageOptions): Promise<any> {
  const cleanText = text?.trim();
  if (!cleanText && !imageUrl) {
    throw new Error("sendMetaMessage requires text or an imageUrl");
  }

  const token = cleanToken(pageAccessToken);
  const appSecret = process.env.META_APP_SECRET?.trim();

  let url = "https://graph.facebook.com/v21.0/me/messages";
  if (appSecret) {
    const appSecretProof = crypto.createHmac("sha256", appSecret).update(token).digest("hex");
    url += `?appsecret_proof=${appSecretProof}`;
  }

  // Messenger's Send API accepts either an attachment or text per call; send both in order when present.
  const payloads: Array<Record<string, unknown>> = [];
  if (imageUrl) {
    payloads.push({ attachment: { type: "image", payload: { url: imageUrl, is_reusable: true } } });
  }
  if (cleanText) {
    payloads.push({ text: cleanText });
  }

  let lastData: any;
  for (const message of payloads) {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        recipient: { id: recipientPsid },
        messaging_type: "RESPONSE",
        message,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Meta Graph API Error:", data);
      throw new Error(data.error?.message || "Failed to send Meta message");
    }

    lastData = data;
  }

  return lastData;
}

interface MetaUserProfile {
  first_name?: string;
  last_name?: string;
  profile_pic?: string;
}

export async function getUserProfile(
  pageAccessToken: string,
  psid: string,
): Promise<MetaUserProfile | null> {
  const token = cleanToken(pageAccessToken);
  const appSecret = process.env.META_APP_SECRET?.trim();

  const params = new URLSearchParams({
    fields: "first_name,last_name,profile_pic",
    access_token: token,
  });

  if (appSecret) {
    const appSecretProof = crypto.createHmac("sha256", appSecret).update(token).digest("hex");
    params.set("appsecret_proof", appSecretProof);
  }

  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${psid}?${params.toString()}`);
    const data = await response.json();

    if (!response.ok) {
      console.warn("Meta getUserProfile warning:", data.error?.message || data);
      return null;
    }

    return data;
  } catch (err) {
    console.error("Meta getUserProfile fetch failed:", err);
    return null;
  }
}

/**
 * True when a Facebook user token was issued to THIS app. Without it, a token
 * a user granted to any other app could be replayed here to sign in as them.
 */
export async function isTokenForThisApp(userToken: string): Promise<boolean> {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();

  if (!appId || !appSecret) {
    if (process.env.NODE_ENV === "production") return false;
    console.warn("⚠️ META_APP_ID/META_APP_SECRET missing: skipping Facebook token app check (dev only).");
    return true;
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(
        cleanToken(userToken),
      )}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`,
    );
    const data = await res.json();
    return res.ok && data.data?.is_valid === true && String(data.data.app_id) === appId;
  } catch (err) {
    console.error("Facebook debug_token check failed:", err);
    return false;
  }
}

/** True when the token really belongs to this Page (blocks claiming Pages you do not own). */
export async function verifyPageToken(pageId: string, accessToken: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/me?fields=id&access_token=${encodeURIComponent(cleanToken(accessToken))}`,
    );
    const data = await res.json();
    return res.ok && data.id === pageId;
  } catch (err) {
    console.error("Meta page token verification failed:", err);
    return false;
  }
}

/** Subscribes the Page to this app's webhooks. Returns false if Meta refuses. */
export async function subscribePage(pageId: string, accessToken: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${pageId}/subscribed_apps?subscribed_fields=messages,messaging_postbacks&access_token=${encodeURIComponent(cleanToken(accessToken))}`,
      { method: "POST" },
    );
    if (!res.ok) console.warn(`Meta webhook subscription failed for page ${pageId}:`, await res.text());
    return res.ok;
  } catch (err) {
    console.warn(`Meta webhook subscription failed for page ${pageId}:`, err);
    return false;
  }
}

/** Saves a connected Page. The returned row omits the Page access token. */
export function savePage(page: {
  workspaceId: string;
  pageId: string;
  pageName: string;
  accessToken: string;
}) {
  const accessToken = encryptSecret(cleanToken(page.accessToken));
  return prisma.connectedPage.upsert({
    where: { pageId: page.pageId },
    update: { workspaceId: page.workspaceId, accessToken, pageName: page.pageName },
    create: {
      workspaceId: page.workspaceId,
      platform: "FACEBOOK",
      pageId: page.pageId,
      pageName: page.pageName,
      accessToken,
      personaPrompt: "You are a helpful AI customer support assistant. Reply politely and concisely.",
    },
    omit: { accessToken: true },
  });
}
