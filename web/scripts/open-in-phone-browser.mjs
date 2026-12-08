#!/usr/bin/env node

const api = (process.env.CURSOR_MOBILE_API || process.env.CURSOR_PHONE_API || "http://127.0.0.1:3000").replace(/\/+$/, "");

function pickUrl(argv) {
  for (const arg of argv) {
    const trimmed = String(arg || "")
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
  }
  return "";
}

const url = pickUrl(process.argv.slice(2));
if (!url) process.exit(0);

try {
  const target = new URL(url);
  const self = new URL(api);
  if (target.origin === self.origin) process.exit(0);
} catch {
  process.exit(0);
}

try {
  await fetch(`${api}/api/browser`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, reveal: true }),
  });
} catch {
  // Phone API may be restarting; do not fall through to the OS browser.
}
