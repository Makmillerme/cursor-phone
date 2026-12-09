/** VS Code–like explorer decoration kinds (safe for client imports). */
export type GitDecorKind = "untracked" | "added" | "modified" | "deleted" | "conflict" | "renamed";

export type GitStatusMap = Record<string, GitDecorKind>;
