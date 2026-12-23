import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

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
  return { opened, sent }
}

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
  expect(l.sent).toEqual([{ t: 'result', id: '1', result: 'entered' }, { t: 'result', id: '2', result: 'entered' }])
})

test('joins a line that came in pieces', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const whole = `${JSON.stringify({ t: 'offer', id: '1', text: 'a' })}\n`
  const l = link(on, [[{ stream: 'stdout', text: whole.slice(0, 9) }, { stream: 'stdout', text: whole.slice(9) }]])
  await $.session.start(START)
  await clock.settle()
  expect(l.sent).toEqual([{ t: 'result', id: '1', result: 'entered' }])
})

test('says why a prompt was dropped', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  on('prompt.submit', () => ({ drop: 'stopped' }))
  const l = link(on, [[line({ t: 'offer', id: '1', text: 'a' })]])
  await $.session.start(START)
  await clock.settle()
  expect(l.sent).toEqual([{ t: 'result', id: '1', result: 'dropped', reason: 'stopped' }])
})

test('reports a broken line and goes on', async ($, on) => {
  const clock = mock.clock(on)
  mock.env(on, VARS)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const l = link(on, [[{ stream: 'stdout', text: 'nope\n' }, line({ t: 'offer', id: '1', text: 'a' })]])
  await $.session.start(START)
  await clock.settle()
  expect(l.sent).toEqual([{ t: 'error', reason: 'broken line' }, { t: 'result', id: '1', result: 'entered' }])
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
