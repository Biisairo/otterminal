import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const OTTERCTL = __OTTERCTL__;
const AGENT = __AGENT__;
const HANDOFF = __HANDOFF__;
const ASK_TOOL = __ASK_TOOL__;
const DETAIL_MAX = 4000;
const INPUT_MAX = 16 * 1024;
const FLUSH_MS = 1500;
const LINK_GAP_FIRST_MS = 100;
const LINK_GAP_MAX_MS = 2000;
const IDLE_RETRY_MS = 150;
const LAND_MS = 10_000;
const DRAFT_CHECK_MS = [0, 30, 120];
const ASK_MS = 10_000;
const TOOL_LIST_MS = 3000;
const TOOL_PREFIX = "mcp__otterminal__";
const CHAT_SEND_TOOL = `${TOOL_PREFIX}chat_send`;
const HANDOFF_COMMAND = "otterminal:migration";
const CHAT_MCP = ["chat-mcp", "--agent", AGENT];
const CHAT_HEAD = /^\[otterminal 채팅\].* room="([\w-]{1,128})", reply_to="([\w-]{1,128})"/gm;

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

const usageOf = (ctx) => quiet(() => ctx.getContextUsage()) || {};

const foreground = (ctx) => quiet(() => ctx.hasUI, false) !== false;

const ident = (ctx) =>
  quiet(() => {
    const sm = ctx.sessionManager;
    return { sessionId: sm.getSessionId() || "", transcript: sm.getSessionFile() || "", usage: usageOf(ctx) };
  }, {});

function detailOf(name, input) {
  if (!input) return "";
  if (name === "bash") return String(input.command || "");
  if (["read", "edit", "write", "notebook"].includes(name)) return String(input.path || input.file_path || "");
  if (["grep", "glob", "find"].includes(name)) return String(input.pattern || "");
  return "";
}

const inputOf = (input) => {
  const size = quiet(() => JSON.stringify(input).length, 0);
  if (!size) return {};
  return size > INPUT_MAX ? { inputOver: true } : { input };
};

const lastAssistant = (event) =>
  quiet(() => event.messages.filter((m) => m.role === "assistant").pop(), undefined);

function textOf(message) {
  const parts = message && Array.isArray(message.content) ? message.content : [];
  const text = parts.filter((c) => c.type === "text").map((c) => c.text).join("");
  return text.split(/\s+/).filter(Boolean).join(" ").slice(0, DETAIL_MAX);
}

const userText = (message) => {
  if (!message || message.role !== "user") return "";
  if (typeof message.content === "string") return message.content;
  return (message.content || []).map((c) => c.text || "").join("");
};

function openLink({ onOffer, onLost }) {
  let child;
  let gap = LINK_GAP_FIRST_MS;
  let isWanted = false;
  let isClosed = false;

  const tell = (message) => quiet(() => child && child.stdin.write(JSON.stringify(message) + "\n"));

  const read = (line) => {
    const message = quiet(() => JSON.parse(line));
    if (!message) tell({ t: "error", reason: "broken line" });
    else if (message.t === "closed") isClosed = true;
    else if (message.t === "offer") onOffer(message);
  };

  const again = () => {
    setTimeout(start, gap).unref();
    gap = Math.min(gap * 2, LINK_GAP_MAX_MS);
  };

  function start() {
    if (child || isClosed || !isWanted) return;
    const openedAt = Date.now();
    const p = quiet(() => spawn(OTTERCTL, ["prompt-link"], { stdio: ["pipe", "pipe", "ignore"] }));
    if (!p) return again();
    child = p;
    const lost = () => {
      if (child !== p) return;
      child = undefined;
      onLost();
      if (Date.now() - openedAt > LINK_GAP_MAX_MS) gap = LINK_GAP_FIRST_MS;
      again();
    };
    let rest = "";
    p.on("error", lost);
    p.on("close", lost);
    p.stdin.on("error", () => {});
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (piece) => {
      if (child !== p) return;
      const lines = (rest + piece).split("\n");
      rest = lines.pop();
      lines.forEach(read);
    });
    for (const handle of [p, p.stdin, p.stdout]) quiet(() => handle.unref());
  }

  return {
    tell,
    open: () => {
      isWanted = true;
      start();
    },
    close: () => {
      isWanted = false;
      const p = child;
      child = undefined;
      onLost();
      quiet(() => p && p.stdin.end());
    },
  };
}

function openDoor(pi, current) {
  const held = [];
  const flying = [];
  let isRunning = false;
  let timer;

  const isIdle = () => !isRunning && quiet(() => current().isIdle(), true) !== false;
  const draft = () => quiet(() => current().ui.getEditorText(), "") || "";

  const settle = (item, result, reason) => {
    const at = flying.indexOf(item);
    if (at < 0) return;
    flying.splice(at, 1);
    item.settle(result, reason);
  };

  const watch = (item) =>
    setTimeout(() => {
      if (!flying.includes(item)) return;
      if (isIdle()) settle(item, "dropped", "not entered");
      else watch(item);
    }, LAND_MS).unref();

  const send = (item, options) => {
    flying.push(item);
    watch(item);
    const failed = (error) => settle(item, "dropped", String(error));
    try {
      const args = options ? [item.text, options] : [item.text];
      Promise.resolve(pi.sendUserMessage(...args)).catch(failed);
    } catch (error) {
      failed(error);
    }
  };

  const flush = () => {
    clearTimeout(timer);
    const at = held.findIndex((item) => !item.mid);
    if (at < 0) return;
    if (!flying.length && isIdle()) send(held.splice(at, 1)[0]);
    if (held.some((item) => !item.mid)) timer = setTimeout(flush, IDLE_RETRY_MS).unref();
  };

  const takeMid = () => {
    const mid = held.filter((item) => item.mid);
    const rest = held.filter((item) => !item.mid);
    held.splice(0, held.length, ...rest);
    return mid;
  };

  return {
    put: (item) => {
      if (item.mid && !isRunning) return item.settle("missed");
      held.push(item);
      flush();
    },
    started: () => {
      isRunning = true;
    },
    stepped: (event, ctx) => {
      const stop = quiet(() => event.message.stopReason);
      const isStopped = stop === "aborted" || stop === "error" || quiet(() => ctx.signal.aborted, false);
      if (isStopped || !(event.toolResults || []).length) return;
      for (const item of takeMid()) send(item, { deliverAs: "steer" });
    },
    finished: () => {
      isRunning = false;
      for (const item of takeMid()) item.settle("missed");
    },
    landed: (text) => {
      const item = flying.find((i) => text.includes(i.text));
      if (!item) return;
      const kept = draft();
      settle(item, "entered");
      if (!kept) return;
      for (const ms of DRAFT_CHECK_MS) {
        setTimeout(() => quiet(() => draft() || current().ui.setEditorText(kept)), ms).unref();
      }
    },
    isSending: () => flying.length > 0,
    lost: () => {
      held.splice(0, held.length, ...held.filter((item) => item.isOwn));
    },
  };
}

const chatsIn = (text) =>
  [...text.matchAll(CHAT_HEAD)].map(([, room, id]) => ({ room, id, key: `${room} ${id}` }));

const reminderOf = (owed) =>
  [
    "[otterminal] 사용자가 채팅으로 한 말에 채팅으로 답하지 않고 턴이 끝났다. 채팅을 보는 사용자는 터미널을 보지 않는다. 아래 글마다 chat_send 로 답한다. 터미널에 쓴 글을 옮기지 말고 채팅에 맞게 짧게 새로 쓴다.",
    ...[...owed].map(([room, id]) => `- room="${room}", reply_to="${id}"`),
  ].join("\n");

function watchChats(submit, tell) {
  const offered = new Set();
  const owed = new Map();
  let asked;
  let isReminded = false;

  const giveUp = (rooms) => {
    for (const room of rooms) {
      const id = owed.get(room);
      if (id === undefined) continue;
      owed.delete(room);
      tell({ t: "unanswered", room, id });
    }
  };

  const remind = () => {
    const mine = { text: reminderOf(owed), rooms: [...owed.keys()] };
    asked = mine;
    submit(mine.text, (result) => {
      if (result === "entered" || asked !== mine) return;
      asked = undefined;
      giveUp(mine.rooms);
    });
  };

  return {
    offered: (text) => {
      for (const { key } of chatsIn(text)) offered.add(key);
    },
    landed: (text) => {
      for (const { room, id, key } of chatsIn(text)) {
        if (offered.delete(key)) owed.set(room, id);
      }
      isReminded ||= asked !== undefined && text.includes(asked.text);
    },
    sent: (room) => owed.delete(room),
    ended: (stop) => {
      if (stop === "aborted") {
        owed.clear();
        asked = undefined;
      } else if (isReminded) {
        giveUp(asked.rooms);
        asked = undefined;
      }
      isReminded = false;
      if (asked || !owed.size) return;
      if (stop === "error") giveUp([...owed.keys()]);
      else remind();
    },
  };
}

const request = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";

function readTools() {
  const done = quiet(() =>
    spawnSync(OTTERCTL, CHAT_MCP, {
      input: request(1, "initialize", {}) + request(2, "tools/list", {}),
      env: { ...process.env, OTTERMINAL_TOOL_ID: "" },
      timeout: TOOL_LIST_MS,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    }),
  );
  const answers = String((done && done.stdout) || "")
    .split("\n")
    .map((line) => quiet(() => JSON.parse(line)))
    .filter(Boolean);
  const answerTo = (id) => (answers.find((a) => a.id === id) || {}).result || {};
  return { guide: answerTo(1).instructions || "", list: answerTo(2).tools || [] };
}

function openToolClient() {
  let child;
  let count = 0;

  const start = () => {
    const p = spawn(OTTERCTL, CHAT_MCP, { stdio: ["pipe", "pipe", "ignore"] });
    const calls = new Map();
    const hold = (isHeld) => {
      for (const handle of [p, p.stdin, p.stdout]) quiet(() => (isHeld ? handle.ref() : handle.unref()));
    };
    const settle = (id, answer) => {
      const done = calls.get(id);
      if (!done) return;
      calls.delete(id);
      if (!calls.size) hold(false);
      done(answer);
    };
    const lost = () => {
      if (child && child.p === p) child = undefined;
      for (const id of [...calls.keys()]) settle(id, { error: { message: "otterminal 도구의 연결이 끊겼다" } });
    };
    let rest = "";
    p.on("error", lost);
    p.on("close", lost);
    p.stdin.on("error", () => {});
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (piece) => {
      const lines = (rest + piece).split("\n");
      rest = lines.pop();
      for (const line of lines) {
        const answer = quiet(() => JSON.parse(line));
        if (answer) settle(answer.id, answer);
      }
    });
    hold(false);
    child = { p, calls, hold };
    return child;
  };

  const ask = (method, params) =>
    new Promise((done) => {
      const { p, calls, hold } = child || start();
      count += 1;
      calls.set(count, done);
      hold(true);
      p.stdin.write(request(count, method, params));
    });

  return {
    open: () => quiet(() => child || start()),
    close: () => {
      const last = child;
      child = undefined;
      quiet(() => last && last.p.stdin.end());
    },
    call: async (name, args) => {
      const { result, error } = await ask("tools/call", { name, arguments: args || {} });
      if (error) throw new Error(error.message);
      const content = (result && result.content) || [];
      if (result && result.isError) throw new Error(content.map((c) => c.text || "").join("\n"));
      return { content, details: {} };
    },
  };
}

const sharedTools = () => {
  const key = Symbol.for("otterminal.agent-ext");
  globalThis[key] ??= { ...readTools(), client: openToolClient() };
  return globalThis[key];
};

const askHook = (args, payload) =>
  new Promise((done) => {
    const p = quiet(() => spawn(OTTERCTL, [...args, AGENT], { stdio: ["pipe", "pipe", "ignore"], timeout: ASK_MS }));
    if (!p) return done("");
    let out = "";
    p.on("error", () => done(""));
    p.on("close", () => done(quiet(() => JSON.parse(out).hookSpecificOutput.additionalContext, "") || ""));
    p.stdin.on("error", () => {});
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", (piece) => {
      out += piece;
    });
    p.stdin.end(JSON.stringify(payload));
  });

function addHandoff(pi) {
  pi.registerCommand(HANDOFF_COMMAND, {
    description: "지금 세션의 일을 다음 세션으로 넘긴다",
    handler: async (args, ctx) => {
      const text = readFileSync(HANDOFF, "utf8").replaceAll("$ARGUMENTS", () => args || "");
      if (quiet(() => ctx.isIdle(), true) === false) pi.sendUserMessage(text, { deliverAs: "followUp" });
      else pi.sendUserMessage(text);
    },
  });
}

function addTools(pi, { list, client }) {
  for (const { name, description, inputSchema } of list) {
    quiet(() =>
      pi.registerTool({
        name: TOOL_PREFIX + name,
        label: name,
        description,
        parameters: inputSchema,
        approval: "read",
        loadMode: "essential",
        execute: (_id, args) => client.call(name, args),
      }),
    );
  }
}

function addContext(pi, tools) {
  let guide;

  const readGuide = async () => {
    const text = await askHook(["agent-context"], {});
    if (!text) guide = undefined;
    return [text, tools.guide].filter(Boolean).join("\n\n");
  };
  const note = (event, ctx, extra) =>
    askHook(["ctx-hook"], { hook_event_name: event, session_id: ident(ctx).sessionId, ...extra });

  quiet(() =>
    pi.on("before_agent_start", async (event, ctx) => {
      if (!foreground(ctx)) return;
      guide ??= readGuide();
      const [text, content] = await Promise.all([guide, note("UserPromptSubmit", ctx)]);
      const before = event.systemPrompt;
      return {
        ...(text ? { systemPrompt: Array.isArray(before) ? [...before, text] : `${before}\n\n${text}` } : {}),
        ...(content ? { message: { customType: "otterminal", content, display: false } } : {}),
      };
    }),
  );
  quiet(() =>
    pi.on("tool_result", async (event, ctx) => {
      if (!foreground(ctx)) return;
      const text = await note("PostToolUse", ctx, { tool_name: event.toolName || "" });
      if (text) return { content: [...(event.content || []), { type: "text", text }] };
    }),
  );
}

export default function (pi) {
  let running = false;
  let ended = false;
  let starts = 0;
  let last;
  let main;
  const inputs = new Map();

  const door = openDoor(pi, () => main);
  const link = openLink({
    onOffer: ({ id, text, asUser, mid }) => {
      if (asUser) chats.offered(text);
      door.put({ text, mid, settle: (result, reason) => link.tell({ t: "result", id, result, reason }) });
    },
    onLost: door.lost,
  });
  const tools = process.env.OTTERMINAL_TOOL_ID ? sharedTools() : undefined;
  const chats = watchChats((text, settle) => door.put({ text, isOwn: true, settle }), link.tell);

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

  const begin = (ctx) => {
    running = true;
    ended = false;
    report({ event: "agent_start", ...ident(ctx) });
    door.started();
  };

  const finish = (ctx) => {
    if (ended) return;
    ended = true;
    running = false;
    const stop = last && last.stopReason;
    const isAborted = stop === "aborted";
    const [event, detail] = isAborted
      ? ["interrupted", ""]
      : stop === "error"
        ? ["agent_failed", String(last.errorMessage || "").slice(0, DETAIL_MAX)]
        : ["agent_end", textOf(last)];
    const isOvertaken = isAborted && starts > 1;
    starts = isOvertaken ? 1 : 0;
    report({ event, detail, ...ident(ctx) });
    inputs.clear();
    door.finished();
    chats.ended(stop);
    if (isOvertaken) begin(ctx);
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
  on("session_start", (_e, ctx) => {
    if (!ctx.hasUI || !tools) return;
    link.open();
    tools.client.open();
  });
  on("session_shutdown", () => {
    link.close();
    if (tools) tools.client.close();
  });
  tell("session_shutdown", "session_shutdown");
  on("agent_start", (_e, ctx) => {
    starts += 1;
    begin(ctx);
  });
  on("turn_end", door.stepped);
  on("message_start", (e) => {
    const text = userText(e.message);
    if (!text) return;
    door.landed(text);
    chats.landed(text);
  });
  on("agent_end", (e, ctx) => {
    last = lastAssistant(e);
    const isCut = last && last.stopReason === "aborted" && door.isSending();
    if (!settles && (!e.willContinue || isCut)) finish(ctx);
    else starts = Math.max(0, starts - 1);
  });
  on("agent_settled", (_e, ctx) => finish(ctx));
  on("tool_call", (e, ctx) => {
    const tool = e.toolName || "";
    const isAsking = tool !== "" && tool === ASK_TOOL;
    inputs.set(e.toolCallId, e.input);
    report({
      event: isAsking ? "question" : "tool_call",
      tool,
      detail: detailOf(tool, e.input),
      ...(isAsking ? inputOf(e.input) : {}),
      ...ident(ctx),
    });
  });
  tell("tool_result", "tool_result", (e) => ({ tool: e.toolName || "" }));
  on("tool_result", (e) => {
    inputs.delete(e.toolCallId);
    if (e.toolName === CHAT_SEND_TOOL && !e.isError) chats.sent(quiet(() => e.input.room));
  });
  tell("auto_compaction_start", "compaction");
  tell("session_compact", "compaction");
  tell("tool_approval_requested", "waiting", (e) => {
    const input = e.input || inputs.get(e.toolCallId);
    return {
      tool: e.toolName || "",
      detail: detailOf(e.toolName, input) || String(e.reason || ""),
      ...inputOf(input),
    };
  });
  tell("tool_approval_resolved", "tool_result", (e) => ({ tool: e.toolName || "" }));
  tell("ui_prompt_start", "waiting", (e) => ({ detail: String(e.title || "") }));
  on("ui_prompt_end", (_e, ctx) => report({ event: running ? "turn_start" : "session_start", ...ident(ctx) }));
  if (!tools) return;
  addTools(pi, tools);
  quiet(() => addHandoff(pi));
  addContext(pi, tools);
}
