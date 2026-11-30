import { queryOptions } from "@tanstack/react-query";
import { apiFetch } from "./api";
import type { Usage } from "../types/api";

// Kept free of React and of AuthContext so AuthContext can use it without an import cycle.
export const queryKeys = {
  usage: ["usage"] as const,
  pages: ["pages"] as const,
  agent: ["agent"] as const,
  documents: ["documents"] as const,
  sessions: ["sessions"] as const,
  messages: (sessionId: string) => ["messages", sessionId] as const,
  members: ["members"] as const,
  invites: ["invites"] as const,
};

export const usageQueryOptions = (enabled: boolean) =>
  queryOptions({
    queryKey: queryKeys.usage,
    queryFn: () => apiFetch<Usage>("/workspace/usage"),
    enabled,
    // Re-sync the plan in the background so a missed refresh heals itself.
    refetchInterval: 2 * 60 * 1000,
  });
