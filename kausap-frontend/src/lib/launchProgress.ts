import type { AgentProfile, ConnectedPage, DocumentRow, Usage } from "../types/api";

export interface LaunchSteps {
  connect_fb: boolean;
  setup_agent: boolean;
  upload_knowledge: boolean;
  test_playground: boolean;
}

export function computeLaunchSteps(input: {
  pages?: ConnectedPage[] | null;
  agent?: Pick<AgentProfile, "instructions"> | null;
  documents?: DocumentRow[] | null;
  usage?: Pick<Usage, "messagesUsed"> | null;
}): LaunchSteps {
  return {
    connect_fb: (input.pages?.length ?? 0) > 0,
    setup_agent: !!input.agent?.instructions?.trim(),
    upload_knowledge: (input.documents?.length ?? 0) > 0,
    test_playground: (input.usage?.messagesUsed ?? 0) > 0,
  };
}

export function countDone(steps: LaunchSteps): { completed: number; total: number } {
  const done = Object.values(steps).filter(Boolean).length;
  return { completed: done, total: Object.keys(steps).length };
}
