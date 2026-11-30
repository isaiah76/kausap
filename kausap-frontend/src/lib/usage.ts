import type { Usage } from "../types/api";

/** Percent math shared by DashboardSidebar and the billing section of SettingsTab. */

export function getUsagePercent(usage: Pick<Usage, "messagesUsed" | "messageLimit"> | null | undefined) {
  if (!usage || !usage.messageLimit) return 0;

  const percent = (usage.messagesUsed / usage.messageLimit) * 100;
  if (!Number.isFinite(percent)) return 0;

  return Math.max(0, Math.min(100, Math.round(percent)));
}
