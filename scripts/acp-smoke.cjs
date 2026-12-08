const { spawn } = require("child_process");
const readline = require("readline");
const agentBin = process.env.CURSOR_AGENT_BIN || "agent";
const proc = spawn(agentBin, ["acp"], { stdio: ["pipe", "pipe", "pipe"], shell: true });
let nextId = 1;
const pending = new Map();
function send(method, params) {
  const id = nextId++;
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { pending.delete(id); reject(new Error("timeout " + method)); }, 60000);
    pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
  });
}
function respond(id, result) {
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}
const rl = readline.createInterface({ input: proc.stdout });
rl.on("line", (line) => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  if (msg.id && (msg.result || msg.error)) {
    const w = pending.get(msg.id); if (!w) return; pending.delete(msg.id);
    msg.error ? w.reject(Object.assign(new Error(msg.error.message || "err"), { data: msg.error })) : w.resolve(msg.result);
    return;
  }
  if (msg.method === "session/request_permission") {
    respond(msg.id, { outcome: { outcome: "selected", optionId: "allow-once" } });
  }
});
proc.stderr.on("data", (d) => process.stderr.write(d));
(async () => {
  try {
    const init = await send("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: "cursor-phone-smoke", version: "0.1.0" },
    });
    console.log("OK initialize", JSON.stringify({ protocolVersion: init.protocolVersion, authMethods: init.authMethods }).slice(0, 300));
    try {
      await send("authenticate", { methodId: "cursor_login" });
      console.log("OK authenticate");
    } catch (e) {
      console.log("AUTH_NEEDED", e.message);
    }
    process.exitCode = 0;
  } catch (e) {
    console.error("FAIL", e.message);
    process.exitCode = 1;
  } finally {
    try { proc.stdin.end(); } catch {}
    proc.kill();
    setTimeout(() => process.exit(process.exitCode || 0), 200);
  }
})();
