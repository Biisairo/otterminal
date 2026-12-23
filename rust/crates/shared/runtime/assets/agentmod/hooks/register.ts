import type { AgentInfo, Child, EngineInterface, Register, Timer } from 'claude-code'

type Offer = { t: 'offer'; id: string; text: string; asUser?: boolean }
type FromLink = Offer | { t: 'closed' }

const RESTART_FIRST_MS = 100
const RESTART_MAX_MS = 2000
const ENDED_KEEP_MS = 25_000
const SETTLE_MS = 1000
const ENDED: readonly AgentInfo['taskStatus'][] = ['completed', 'failed', 'killed']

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
    started: ask,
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

export const register: Register = on => {
  let agents: ReturnType<typeof agentWatch> | undefined

  on('classic.SubagentStart', (_, e, next) => {
    agents?.started()

    return next(e)
  })

  on('classic.SubagentStop', (_, e, next) => {
    agents?.stopped()

    return next(e)
  })

  on('classic.PostToolUse', (_, e, next) => {
    agents?.moved(e.agent_id)

    return next(e)
  })

  on('classic.PostToolUseFailure', (_, e, next) => {
    agents?.moved(e.agent_id)

    return next(e)
  })

  on('turn.start', (_, e, next) => {
    agents?.moved(e.agentId)

    return next(e)
  })

  on('turn.complete', (_, e, next) => {
    if (e.agentId === undefined) agents?.moved()
    else agents?.stopped()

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

    const serve = async (): Promise<boolean> => {
      const opened = await $.process.open({ argv: [`${home}/bin/otterctl`, 'prompt-link'] })
      token = opened.token
      agents?.opened()
      const submit = async ({ id, text, asUser }: Offer) => {
        const outcome = await $.prompt.submit(asUser ? { text, asUser: true } : { text }).then(
          done => (done.drop === undefined ? { result: 'entered' } : { result: 'dropped', reason: done.drop }),
          error => ({ result: 'dropped', reason: String(error) }),
        )

        await send({ t: 'result', id, ...outcome })
      }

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

          if (message?.t === 'offer') void submit(message)
          else if (message?.t === 'closed') isClosed = true
          else await send({ t: 'error', reason: 'broken line' })
        }
      }
    }

    const keep = async () => {
      let gap = RESTART_FIRST_MS

      for (;;) {
        const openedAt = await $.clock.now()

        if (await serve().catch(() => false)) return
        if ((await $.clock.now()) - openedAt > RESTART_MAX_MS) gap = RESTART_FIRST_MS

        await $.clock.sleep(gap)
        gap = Math.min(gap * 2, RESTART_MAX_MS)
      }
    }

    agents = agentWatch($, send)
    void keep().catch(() => undefined)

    return started
  })
}
