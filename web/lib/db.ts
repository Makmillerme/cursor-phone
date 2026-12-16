import path from "node:path";
import { PrismaClient } from "@prisma/client";

import { stateDir } from "@/lib/runtime-config";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function databaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  return `file:${path.join(stateDir(), "app.db")}`;
}

export function getPrisma() {
  const url = databaseUrl();
  process.env.DATABASE_URL = url;
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({
      datasources: { db: { url } },
    });
  }
  return globalForPrisma.prisma;
}

/** Lazy singleton — safe for Next.js hot reload. */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
