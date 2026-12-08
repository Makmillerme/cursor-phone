import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { stateDir } from "@/lib/runtime-config";

type Stored = { githubToken?: string; githubUser?: string };

function file() {
  return path.join(stateDir(), "integrations.json");
}

function read(): Stored {
  try {
    return JSON.parse(readFileSync(file(), "utf8")) as Stored;
  } catch {
    return {};
  }
}

function write(next: Stored) {
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(file(), JSON.stringify(next, null, 2), "utf8");
}

export function integrationEnv(): Record<string, string> {
  const { githubToken } = read();
  return githubToken ? { GH_TOKEN: githubToken, GITHUB_TOKEN: githubToken } : {};
}

export function integrationStatus() {
  const { githubToken, githubUser } = read();
  return { github: { connected: Boolean(githubToken), user: githubUser ?? null } };
}

export async function connectGithub(token: string) {
  const response = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token}`, "User-Agent": "cursor-mobile" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("GitHub відхилив токен");
  const body = (await response.json()) as { login?: string };
  write({ ...read(), githubToken: token, githubUser: body.login ?? "github" });
  return body.login ?? "github";
}

export function disconnectGithub() {
  const current = read();
  delete current.githubToken;
  delete current.githubUser;
  write(current);
}
