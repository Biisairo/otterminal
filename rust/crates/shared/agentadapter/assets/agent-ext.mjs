import { spawn } from "node:child_process";

const OTTERCTL = __OTTERCTL__;
const AGENT = __AGENT__;
const DETAIL_MAX = 4000;
const FLUSH_MS = 1500;

const quiet = (f, fallback) => {
  try {
    return f();
  } catch {
    return fallback;
  }
};

const pending = [];
let sending;

const send = (payload) =>
  new Promise((done) => {
    try {
      const p = spawn(OTTERCTL, ["activity", AGENT], { stdio: ["pipe", "ignore", "ignore"] });
      p.on("error", done);
      p.on("close", done);
      p.stdin.on("error", () => {});
      p.stdin.end(JSON.stringify(payload) + "\n");
    } catch {
      done();
    }
  });

async function drain() {
  while (pending.length) await send(pending.shift());
  sending = undefined;
}

function report(payload) {
  pending.push(payload);
  sending ??= drain();
}

const flushed = () =>
  Promise.race([sending, new Promise((done) => setTimeout(done, FLUSH_MS).unref())]);

const foreground = (ctx) => quiet(() => ctx.hasUI, false) !== false;

const ident = (ctx) =>
  quiet(() => {
    const sm = ctx.sessionManager;
    return { sessionId: sm.getSessionId() || "", transcript: sm.getSessionFile() || "" };
  }, {});

function detailOf(name, input) {
  if (!input) return "";
  if (name === "bash") return String(input.command || "");
  if (["read", "edit", "write", "notebook"].includes(name)) return String(input.path || input.file_path || "");
  if (["grep", "glob", "find"].includes(name)) return String(input.pattern || "");
  return "";
}

const lastAssistant = (event) =>
  quiet(() => event.messages.filter((m) => m.role === "assistant").pop(), undefined);

function textOf(message) {
  const parts = message && Array.isArray(message.content) ? message.content : [];
  const text = parts.filter((c) => c.type === "text").map((c) => c.text).join("");
  return text.split(/\s+/).filter(Boolean).join(" ").slice(0, DETAIL_MAX);
}

export default function (pi) {
  let running = false;
  let ended = false;
  let last;
  let main;

  const on = (name, handler) =>
    quiet(() =>
      pi.on(name, async (event, ctx) => {
        quiet(() => {
          if (!foreground(ctx)) return;
          main = ctx;
          handler(event || {}, ctx);
        });
        if (name === "session_shutdown") await flushed();
      }),
    );
  const tell = (name, event, extra) =>
    on(name, (e, ctx) => report({ event, ...(extra ? extra(e) : {}), ...ident(ctx) }));

  const finish = (ctx) => {
    if (ended) return;
    ended = true;
    running = false;
    const event = last && last.stopReason === "aborted" ? "interrupted" : "agent_end";
    report({ event, detail: event === "agent_end" ? textOf(last) : "", ...ident(ctx) });
  };

  const settles = typeof pi.registerMcpServer === "function";

  quiet(() =>
    pi.events.on("task:subagent:lifecycle", (e) => {
      if (!main || !e) return;
      report({
        event: "subagent",
        agentId: String(e.id || ""),
        agentType: String(e.agent || ""),
        status: String(e.status || ""),
        detail: String(e.description || ""),
        ...ident(main),
      });
    }),
  );
  tell("session_start", "session_start");
  tell("session_shutdown", "session_shutdown");
  on("agent_start", (_e, ctx) => {
    running = true;
    ended = false;
    report({ event: "agent_start", ...ident(ctx) });
  });
  on("agent_end", (e, ctx) => {
    last = lastAssistant(e);
    if (!settles && !e.willContinue) finish(ctx);
  });
  on("agent_settled", (_e, ctx) => finish(ctx));
  tell("tool_call", "tool_call", (e) => ({ tool: e.toolName || "", detail: detailOf(e.toolName, e.input) }));
  tell("tool_result", "tool_result", (e) => ({ tool: e.toolName || "" }));
  tell("auto_compaction_start", "compaction");
  tell("session_compact", "compaction");
  tell("tool_approval_requested", "waiting", (e) => ({
    tool: e.toolName || "",
    detail: detailOf(e.toolName, e.input) || String(e.reason || ""),
  }));
  tell("tool_approval_resolved", "tool_result", (e) => ({ tool: e.toolName || "" }));
  tell("ui_prompt_start", "waiting", (e) => ({ detail: String(e.title || "") }));
  on("ui_prompt_end", (_e, ctx) => report({ event: running ? "turn_start" : "session_start", ...ident(ctx) }));
}
