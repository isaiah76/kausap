import { Router, Response } from "express";
import { requireAuth, requireOwner, AuthRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { PLAN_CONFIG, getActiveWorkspacePlan } from "../lib/limits.js";
import { exchangeForLongLivedToken, isTokenForThisApp, verifyPageToken, subscribePage, savePage } from "../lib/meta.js";
import { idempotent } from "../middleware/idempotency.js";

export const pageRouter = Router();

pageRouter.get("/", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const workspaceId = req.user?.workspaceId;
    if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

    const pages = await prisma.connectedPage.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      omit: { accessToken: true },
    });

    return res.json(pages);
  } catch (error) {
    return res.status(500).json({ error: "Failed to fetch connected pages" });
  }
});

pageRouter.post(
  "/facebook/pages",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const { userAccessToken } = req.body;
      if (!userAccessToken) {
        return res.status(400).json({ error: "userAccessToken is required" });
      }

      if (typeof userAccessToken !== "string" || !(await isTokenForThisApp(userAccessToken))) {
        return res.status(400).json({ error: "Invalid Facebook access token" });
      }

      // 1. Upgrade to a 60-day long-lived user token
      const longLivedUserToken = await exchangeForLongLivedToken(userAccessToken);

      // 2. Fetch pages using the upgraded token (returns permanent page tokens)
      const response = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,category,picture&access_token=${encodeURIComponent(
          longLivedUserToken,
        )}`,
      );
      const data = await response.json();

      if (!response.ok) {
        return res.status(400).json({
          error: data.error?.message || "Failed to fetch Facebook Pages from Meta",
        });
      }

      const pages = (data.data || []).map((p: any) => ({
        pageId: p.id,
        pageName: p.name,
        accessToken: p.access_token,
        category: p.category,
        picture: p.picture?.data?.url || null,
      }));

      return res.json({ pages });
    } catch (error) {
      return res.status(500).json({ error: "Internal server error" });
    }
  },
);

pageRouter.post("/connect", requireAuth, requireOwner, idempotent, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const workspaceId = req.user?.workspaceId;
    const { pageId, pageName, accessToken } = req.body;

    if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });
    if (!pageId || !pageName || !accessToken) {
      return res.status(400).json({ error: "pageId, pageName, and accessToken are required" });
    }

    let plan: keyof typeof PLAN_CONFIG;
    try {
      ({ plan } = await getActiveWorkspacePlan(workspaceId));
    } catch {
      return res.status(403).json({
        error: "Connecting Facebook pages requires a Pro plan upgrade.",
        code: "UPGRADE_REQUIRED",
      });
    }

    if (!PLAN_CONFIG[plan].allowSocialConnections) {
      return res.status(403).json({
        error: "Connecting Facebook pages requires a Pro plan upgrade.",
        code: "UPGRADE_REQUIRED",
      });
    }

    const existingPage = await prisma.connectedPage.findUnique({
      where: { pageId },
      select: { workspaceId: true },
    });

    if (existingPage && existingPage.workspaceId !== workspaceId) {
      return res.status(409).json({
        error: "This Facebook Page is already connected to a different workspace.",
      });
    }

    if (!(await verifyPageToken(pageId, accessToken))) {
      return res.status(400).json({ error: "That access token does not belong to this Facebook Page." });
    }

    if (!(await subscribePage(pageId, accessToken))) {
      return res.status(502).json({ error: "Facebook refused the webhook subscription for this Page." });
    }

    const connectedPage = await savePage({ workspaceId, pageId, pageName, accessToken });

    return res.json({ success: true, page: connectedPage });
  } catch (error) {
    return res.status(500).json({ error: "Failed to connect page" });
  }
});

pageRouter.delete(
  "/:pageId",
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user?.workspaceId;
      const { pageId } = req.params as { pageId: string };

      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const result = await prisma.connectedPage.deleteMany({
        where: { pageId, workspaceId },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Page not found" });
      }

      return res.json({
        success: true,
        message: `Page ${pageId} disconnected successfully`,
      });
    } catch (error) {
      return res.status(500).json({ error: "Failed to disconnect page" });
    }
  },
);
