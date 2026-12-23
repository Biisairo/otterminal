import type { Register } from 'claude-code'

type Offer = { t: 'offer'; id: string; text: string; asUser?: boolean }
type FromLink = Offer | { t: 'closed' }

const RESTART_FIRST_MS = 100
const RESTART_MAX_MS = 2000

const parse = (line: string): Promise<FromLink | undefined> =>
  Promise.resolve(line)
    .then(text => JSON.parse(text) as FromLink)
    .catch(() => undefined)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const tool = await $.env.get('OTTERMINAL_TOOL_ID')
    const home = await $.env.get('OTTERMINAL_HOME')

    if (!e.isInteractive || !tool || !home) return started

    const serve = async (): Promise<boolean> => {
      const { token } = await $.process.open({ argv: [`${home}/bin/otterctl`, 'prompt-link'] })
      const send = (message: object) =>
        $.process.send({ token, text: `${JSON.stringify(message)}\n` }).catch(() => undefined)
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
        const piece = await $.process.read({ token })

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

    void keep().catch(() => undefined)

    return started
  })
}
