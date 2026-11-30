import type {
  Message as ApiMessage,
  ConnectedPage,
  Session as ApiSession,
} from "../../../kausap-backend/src/types/api.ts";

export type {
  WorkspaceRole,
  PlanName,
  ChatStatus,
  SenderType,
  DocumentSource,
  User,
  Usage,
  AgentProfile,
  DocumentRow,
  DocumentDetail,
  ConnectedPage,
  SessionPage,
  Member,
  Invite,
} from "../../../kausap-backend/src/types/api.ts";

export interface Message extends ApiMessage {
  /** Client only: an optimistic message that has not been confirmed yet. */
  pending?: boolean;
  /** Client only: the send failed. */
  failed?: boolean;
}

export interface Session extends Omit<ApiSession, "messages"> {
  /** The list endpoint includes only the latest message. */
  messages: Message[];
}

export interface SessionWithMessages extends Omit<Session, "page"> {
  page: ConnectedPage;
}
