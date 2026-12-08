/** @deprecated Use `@/lib/agent-session` — kept as a compatibility re-export. */
export {
  acquire,
  createThread,
  dropSession,
  type ChatEvent,
  type ConfigOption,
  type PromptImage,
  type SessionModel,
  type SessionMode,
} from "@/lib/agent-session";

export type { SessionCommand } from "@/lib/chat-record";
