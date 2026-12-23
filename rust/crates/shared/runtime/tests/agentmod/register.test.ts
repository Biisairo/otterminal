import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'

type Piece = { stream: 'stdout'; text: string } | { exit: { code: number | null; signal: null } }

const VARS = { OTTERMINAL_TOOL_ID: 't1', OTTERMINAL_HOME: '/h' }
const START = { cwd: '/w', surface: 'terminal', isInteractive: true } as const
const EXIT: Piece = { exit: { code: 0, signal: null } }

const line = (m: object): Piece => ({ stream: 'stdout', text: `${JSON.stringify(m)}\n` })

const link = (on: On, runs: Piece[][]) => {
  const opened: (readonly string[])[] = []
  const sent: unknown[] = []
  let pieces: Piece[] = []
  on('process.open', (_, e) => {
    opened.push(e.argv)
    pieces = [...(runs[opened.length - 1] ?? [])]
    return { value: { token: `c${opened.length}` } } as never
  })
  on('process.read', () => {
    const piece = pieces.shift()
    return (piece ? { value: piece } : new Promise(() => {})) as never
  })
  on('process.send', (_, e) => {
    sent.push(JSON.parse(e.text))
    return { value: undefined } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const agents = { now: [] as AgentInfo[], after: undefined as AgentInfo[] | undefined, reads: 0, isBroken: false }
  on('agent.list', () => {
    agents.reads += 1
    if (agents.isBroken) throw new Error('no list')
    return { value: agents.now } as never
  })
  on('tool.call', () => {
    agents.now = agents.after ?? agents.now
    return { result: 'ok' } as never
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return { opened, sent, agents }
}

const agentsIn = (sent: unknown[]) => sent.filter(m => (m as { t: string }).t === 'agents')
const promptsIn = (sent: unknown[]) => sent.filter(m => (m as { t: string }).t !== 'agents')

test('submits what the link offers and returns the result', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const submitted: unknown[] = []
  on('prompt.submit', (_, e) => {
    submitted.push([e.text, e.origin?.kind === 'plugin' ? e.origin.asUser : 'none'])
    return { text: e.text }
  })
  const l = link(on, [[line({ t: 'offer', id: '1', text: 'a', asUser: true }), line({ t: 'offer', id: '2', text: 'b', asUser: false })]])
  await $.session.start(START)
  await clock.settle()
  expect(l.opened).toEqual([['/h/bin/otterctl', 'prompt-link']])
  expect(submitted).toEqual([['a', true], ['b', undefined]])
  expect(promptsIn(l.sent)).toEqual([{ t: 'result', id: '1', result: 'entered' }, { t: 'result', id: '2', result: 'entered' }])
})

test('joins a line that came in pieces', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const whole = `${JSON.stringify({ t: 'offer', id: '1', text: 'a' })}\n`
  const l = link(on, [[{ stream: 'stdout', text: whole.slice(0, 9) }, { stream: 'stdout', text: whole.slice(9) }]])
  await $.session.start(START)
  await clock.settle()
  expect(promptsIn(l.sent)).toEqual([{ t: 'result', id: '1', result: 'entered' }])
})

test('says why a prompt was dropped', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  on('prompt.submit', () => ({ drop: 'stopped' }))
  const l = link(on, [[line({ t: 'offer', id: '1', text: 'a' })]])
  await $.session.start(START)
  await clock.settle()
  expect(promptsIn(l.sent)).toEqual([{ t: 'result', id: '1', result: 'dropped', reason: 'stopped' }])
})

test('reports a broken line and goes on', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const l = link(on, [[{ stream: 'stdout', text: 'nope\n' }, line({ t: 'offer', id: '1', text: 'a' })]])
  await $.session.start(START)
  await clock.settle()
  expect(promptsIn(l.sent)).toEqual([{ t: 'error', reason: 'broken line' }, { t: 'result', id: '1', result: 'entered' }])
})

test('starts the link again after it ends, further apart each time', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[EXIT], [EXIT]])
  await $.session.start(START)
  await clock.settle()
  expect(l.opened.length).toBe(1)
  await clock.advance(100)
  expect(l.opened.length).toBe(2)
  await clock.advance(100)
  expect(l.opened.length).toBe(2)
  await clock.advance(100)
  expect(l.opened.length).toBe(3)
})

test('a superseded link is not started again', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[line({ t: 'closed' }), EXIT]])
  await $.session.start(START)
  await clock.settle()
  await clock.advance(60_000)
  expect(l.opened.length).toBe(1)
})

test('a session nobody sits at opens no link', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [])
  await $.session.start({ ...START, surface: null, isInteractive: false })
  await clock.settle()
  expect(l.opened).toEqual([])
})

test('outside an otterminal tool no link is opened', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, { OTTERMINAL_HOME: '/h' })
  const l = link(on, [])
  await $.session.start(START)
  await clock.settle()
  expect(l.opened).toEqual([])
})

const agent = (over: Partial<AgentInfo> = {}): AgentInfo => ({
  id: 'a1',
  description: 'find it',
  type: 'Explore',
  status: 'running',
  taskStatus: 'running',
  kind: 'local_agent',
  label: 'secret',
  startTime: 7,
  cwd: '/w',
  model: 'claude-haiku-5-5',
  contextWindowSize: 200_000,
  tokenCount: 10,
  tokenSamples: [10],
  hasRow: true,
  ...over,
})

const TASK = {
  id: 'a1',
  agentType: 'Explore',
  status: 'running',
  description: 'find it',
  model: 'claude-haiku-5-5',
  contextWindowSize: 200_000,
  tokenCount: 10,
  startTime: 7,
}
const STARTED = { text: '', turnId: 'n1', agentId: 'a1' }
const READ = { tool: 'Read', input: { file_path: '/w/a' } } as const
const ANSWERED = { turnId: 'n1', reason: 'answer', text: '', durationMs: 1 }

test('tells the agents as the link opens, even none, and again when it opens again', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[EXIT], []])
  const { agents } = l
  await $.session.start(START)
  await clock.settle()
  expect(agentsIn(l.sent)).toEqual([{ t: 'agents', tasks: [] }])
  agents.now = [agent()]
  await clock.advance(100)
  expect(agentsIn(l.sent)).toEqual([{ t: 'agents', tasks: [] }, { t: 'agents', tasks: [TASK] }])
})

test('reads the agents only when something happens', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  await $.session.start(START)
  await clock.settle()
  const idle = agents.reads
  await $.tool.call(READ as never)
  await clock.advance(600_000)
  expect(agents.reads).toBe(idle)
  agents.now = [agent()]
  await $.turn.start(STARTED)
  await clock.settle()
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [TASK] })
  const started = agents.reads
  await clock.advance(600_000)
  expect(agents.reads).toBe(started)
  agents.now = [agent({ tokenCount: 20, effort: 'low' })]
  await $.tool.call({ ...READ, agentId: 'a1' } as never)
  await clock.settle()
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [{ ...TASK, tokenCount: 20, effort: 'low' }] })
  const { length } = l.sent
  await $.tool.call({ ...READ, agentId: 'a1' } as never)
  await clock.settle()
  expect(l.sent.length).toBe(length)
})

test('a tool call tells the agents as it starts and again as it ends', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  agents.now = [agent()]
  await $.session.start(START)
  await clock.settle()
  agents.now = [agent({ tokenCount: 20 })]
  agents.after = [agent({ tokenCount: 30 })]
  await $.tool.call({ ...READ, agentId: 'a1' } as never)
  await clock.settle()
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [{ ...TASK, tokenCount: 30 }] })
  expect(agents.reads).toBe(3)
})

test('hooks no classic event, which the engine keeps from a mod of this tier', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  on('classic.SubagentStart', () => ({}) as never)
  await $.session.start(START)
  await clock.settle()
  const { reads } = agents
  await $.classic.SubagentStart({ agent_id: 'a1', agent_type: 'Explore' })
  await clock.settle()
  expect(agents.reads).toBe(reads)
})

test('an end the list shows late is told a second later, and the row goes after 25 seconds', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  agents.now = [agent()]
  await $.session.start(START)
  await clock.settle()
  await $.turn.complete({ ...ANSWERED, agentId: 'a1' } as never)
  await clock.settle()
  agents.now = [agent({ taskStatus: 'completed', status: 'completed' })]
  await clock.advance(1_000)
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [{ ...TASK, status: 'completed' }] })
  await clock.advance(24_000)
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [{ ...TASK, status: 'completed' }] })
  await clock.advance(1_000)
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [] })
  const { reads } = agents
  await clock.advance(600_000)
  expect(agents.reads).toBe(reads)
})

test('an agent that runs again stays', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  agents.now = [agent({ taskStatus: 'failed', status: 'failed' })]
  await $.session.start(START)
  await clock.settle()
  await clock.advance(10_000)
  agents.now = [agent()]
  await $.turn.start({ text: '', turnId: 'n2', agentId: 'a1' })
  await clock.settle()
  await clock.advance(60_000)
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [TASK] })
})

test('the main turn tells an end nothing else told', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  agents.now = [agent()]
  await $.session.start(START)
  await clock.settle()
  agents.now = []
  await $.turn.complete(ANSWERED as never)
  await clock.settle()
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [] })
})

test('a list that cannot be read is told once and read again later', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const l = link(on, [[]])
  const { agents } = l
  await $.session.start(START)
  await clock.settle()
  agents.isBroken = true
  await $.turn.start(STARTED)
  await clock.settle()
  await $.turn.start(STARTED)
  await clock.settle()
  expect(l.sent.slice(1)).toEqual([{ t: 'error', reason: 'agent list failed' }])
  agents.isBroken = false
  agents.now = [agent()]
  await $.turn.start(STARTED)
  await clock.settle()
  expect(l.sent.at(-1)).toEqual({ t: 'agents', tasks: [TASK] })
})

test('a session nobody sits at reads no agents', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  const { agents } = link(on, [])
  await $.session.start({ ...START, surface: null, isInteractive: false })
  await $.turn.start(STARTED)
  await clock.settle()
  expect(agents.reads).toBe(0)
})
