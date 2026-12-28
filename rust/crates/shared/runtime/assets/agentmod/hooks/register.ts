import type { AgentInfo, Child, EngineInterface, Register, Timer, TurnCompleteReason } from 'claude-code'

type ChatRef = { room: string; id: string }
type Offer = { t: 'offer'; id: string; text: string; chats?: ChatRef[]; mid?: boolean }
type FromLink = Offer | { t: 'closed' }

const RESTART_FIRST_MS = 100
const RESTART_MAX_MS = 2000
const ENDED_KEEP_MS = 25_000
const SETTLE_MS = 1000
const CHAT_SEND_TOOL = 'mcp__otterminal__chat_send'
const CHAT_HEAD = /^\[otterminal 채팅\].* room="([\w-]{1,128})", reply_to="([\w-]{1,128})"/gm
const ENDED: readonly AgentInfo['taskStatus'][] = ['completed', 'failed', 'killed']

const chatsIn = (text: string) =>
  [...text.matchAll(CHAT_HEAD)].flatMap(([, room, id]) =>
    room === undefined || id === undefined ? [] : [{ room, id, key: `${room} ${id}` }],
  )

const parse = (line: string): Promise<FromLink | undefined> =>
  Promise.resolve(line)
    .then(text => JSON.parse(text) as FromLink)
    .catch(() => undefined)

const taskOf = (agent: AgentInfo) => ({
  id: agent.id,
  agentType: agent.type,
  status: agent.taskStatus,
  description: agent.description,
  model: agent.model,
  effort: agent.effort,
  contextWindowSize: agent.contextWindowSize,
  tokenCount: agent.tokenCount,
  startTime: agent.startTime,
})

const agentWatch = ($: EngineInterface, send: (message: object) => Promise<void>) => {
  const ended = new Map<string, { isGone: boolean; timer: Timer }>()
  let told: string | undefined
  let settling: Timer | undefined
  let isAsked = false
  let isReading = false
  let isBroken = false

  const read = async () => {
    const agents = await $.agent.list()
    const endedIds = new Set(agents.filter(agent => ENDED.includes(agent.taskStatus)).map(agent => agent.id))

    for (const [id, { timer }] of ended) {
      if (endedIds.has(id)) continue
      timer.cancel()
      ended.delete(id)
    }

    for (const id of endedIds) {
      if (ended.has(id)) continue
      const timer = $.clock.after(ENDED_KEEP_MS, () => {
        ended.set(id, { isGone: true, timer })
        ask()
      })
      ended.set(id, { isGone: false, timer })
    }

    return agents.filter(agent => !ended.get(agent.id)?.isGone).map(taskOf)
  }

  const run = async () => {
    while (isAsked) {
      isAsked = false

      const tasks = await read()
      const text = JSON.stringify(tasks)
      isBroken = false

      if (text === told) continue
      told = text
      await send({ t: 'agents', tasks })
    }
  }

  const ask = () => {
    isAsked = true
    if (isReading) return
    isReading = true

    void run()
      .catch(async () => {
        if (isBroken) return
        isBroken = true
        await send({ t: 'error', reason: 'agent list failed' })
      })
      .finally(() => {
        isReading = false
        if (isAsked) ask()
      })
  }

  const hasTold = () => told !== undefined && told !== '[]'

  return {
    opened: () => {
      told = undefined
      ask()
    },
    moved: (agentId?: string) => {
      if (agentId !== undefined || hasTold()) ask()
    },
    stopped: () => {
      if (!hasTold()) return
      ask()
      settling?.cancel()
      settling = $.clock.after(SETTLE_MS, ask)
    },
  }
}

const reminderOf = (owed: ReadonlyMap<string, string>) =>
  [
    '[otterminal] 사용자가 채팅으로 한 말에 채팅으로 답하지 않고 턴이 끝났다. 채팅을 보는 사용자는 터미널을 보지 않는다. 아래 글마다 chat_send 로 답한다. 터미널에 쓴 글을 옮기지 말고 채팅에 맞게 짧게 새로 쓴다.',
    ...[...owed].map(([room, id]) => `- room="${room}", reply_to="${id}"`),
  ].join('\n')

const chatWatch = ($: EngineInterface, send: (message: object) => Promise<void>) => {
  const offered = new Set<string>()
  const owed = new Map<string, string>()
  let asked: { text: string; chats: [string, string][] } | undefined
  let isReminded = false

  const owe = (text: string) => {
    for (const { room, id, key } of chatsIn(text)) {
      if (offered.delete(key)) owed.set(room, id)
    }
  }

  const giveUp = (chats: [string, string][]) => {
    for (const [room, id] of chats) {
      if (owed.get(room) !== id) continue
      owed.delete(room)
      void send({ t: 'unanswered', room, id })
    }
  }

  const remind = () => {
    const mine = { text: reminderOf(owed), chats: [...owed] }
    asked = mine
    void $.prompt
      .submit({ text: mine.text, asUser: true })
      .then(done => done.drop === undefined)
      .catch(() => false)
      .then(isEntered => {
        if (isEntered || asked !== mine) return
        asked = undefined
        giveUp(mine.chats)
      })
  }

  return {
    offered: (chats: ChatRef[]) => {
      for (const { room, id } of chats) offered.add(`${room} ${id}`)
    },
    entered: owe,
    started: (text: string) => {
      owe(text)
      isReminded = asked !== undefined && text.includes(asked.text)
    },
    sent: (room: unknown) => {
      if (typeof room === 'string') owed.delete(room)
    },
    ended: (reason: TurnCompleteReason) => {
      if (reason === 'aborted') {
        owed.clear()
        asked = undefined
        return
      }
      if (isReminded && asked !== undefined) {
        giveUp(asked.chats)
        asked = undefined
      }
      if (asked !== undefined || owed.size === 0) return
      if (reason === 'answer') remind()
      else giveUp([...owed])
    },
  }
}

const turnDoor = (submit: (offer: Offer) => Promise<void>, giveBack: (id: string) => Promise<void>) => {
  const held: Offer[] = []
  let running = 0
  let isOpen = false
  let hasFailed = false
  let wake = () => {}

  return {
    serve: async () => {
      for (;;) {
        await new Promise<void>(done => {
          wake = done
        })
        for (const offer of held.splice(0)) void submit(offer)
      }
    },
    offered: (offer: Offer) => {
      if (isOpen) held.push(offer)
      else void giveBack(offer.id)
    },
    started: () => {
      isOpen = true
      running = 0
    },
    ended: () => {
      isOpen = false
      for (const { id } of held.splice(0)) void giveBack(id)
    },
    calling: () => {
      if (running === 0) hasFailed = false
      running += 1
    },
    called: (isOk: boolean) => {
      running = Math.max(0, running - 1)
      if (!isOk) hasFailed = true
      if (isOpen && running === 0 && !hasFailed) wake()
    },
    lost: () => {
      held.length = 0
    },
  }
}

export const register: Register = on => {
  let agents: ReturnType<typeof agentWatch> | undefined
  let door: ReturnType<typeof turnDoor> | undefined
  let chats: ReturnType<typeof chatWatch> | undefined

  on('tool.call', async (_, e, next) => {
    const own = e.agentId === undefined ? door : undefined
    agents?.moved(e.agentId)
    own?.calling()

    const done = await next(e)
    own?.called(done.deny === undefined && !done.isError)
    agents?.moved(e.agentId)
    if (e.tool === CHAT_SEND_TOOL && done.deny === undefined && !done.isError) chats?.sent(e.room)

    return done
  })

  on('turn.start', (_, e, next) => {
    agents?.moved(e.agentId)
    if (e.agentId === undefined) {
      door?.started()
      chats?.started(e.text)
    }

    return next(e)
  })

  on('turn.complete', (_, e, next) => {
    if (e.agentId === undefined) {
      agents?.moved()
      door?.ended()
      chats?.ended(e.reason)
    } else agents?.stopped()

    return next(e)
  })

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const tool = await $.env.get('OTTERMINAL_TOOL_ID')
    const home = await $.env.get('OTTERMINAL_HOME')

    if (!e.isInteractive || !tool || !home) return started

    let token: Child | undefined

    const send = async (message: object) => {
      if (token === undefined) return
      await $.process.send({ token, text: `${JSON.stringify(message)}\n` }).catch(() => undefined)
    }

    const submit = async ({ id, text, chats: owed = [], mid }: Offer) => {
      chats?.offered(owed)
      const outcome = await $.prompt.submit({ text, asUser: true, ...(mid && { wait: false }) }).then(
        done => (done.drop === undefined ? { result: 'entered' } : { result: 'dropped', reason: done.drop }),
        error => ({ result: 'dropped', reason: String(error) }),
      )
      if (mid && outcome.result === 'entered') chats?.entered(text)

      await send({ t: 'result', id, ...outcome })
    }

    const own = turnDoor(submit, id => send({ t: 'result', id, result: 'missed' }))

    const serve = async (): Promise<boolean> => {
      const opened = await $.process.open({ argv: [`${home}/bin/otterctl`, 'prompt-link'] })
      token = opened.token
      agents?.opened()

      let rest = ''
      let isClosed = false

      for (;;) {
        const piece = await $.process.read({ token: opened.token })

        if ('exit' in piece) return isClosed
        if (piece.stream !== 'stdout' || !('text' in piece)) continue

        const lines = (rest + piece.text).split('\n')
        rest = lines.pop() ?? ''

        for (const line of lines) {
          const message = await parse(line)

          if (message?.t === 'offer' && message.mid) own.offered(message)
          else if (message?.t === 'offer') void submit(message)
          else if (message?.t === 'closed') isClosed = true
          else await send({ t: 'error', reason: 'broken line' })
        }
      }
    }

    const keep = async () => {
      let gap = RESTART_FIRST_MS

      for (;;) {
        const openedAt = await $.clock.now()

        const isClosed = await serve().catch(() => false)
        own.lost()

        if (isClosed) return
        if ((await $.clock.now()) - openedAt > RESTART_MAX_MS) gap = RESTART_FIRST_MS

        await $.clock.sleep(gap)
        gap = Math.min(gap * 2, RESTART_MAX_MS)
      }
    }

    agents = agentWatch($, send)
    chats = chatWatch($, send)
    door = own
    void own.serve().catch(() => undefined)
    void keep().catch(() => undefined)

    return started
  })
}
