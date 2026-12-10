import { expect, mock, test } from 'claude-code/testing'

const MIN = 60 * 1000

const BAND = { plugin: 'usage-meter', component: 'AbovePrompt', surface: 'desktop', viewport: { columns: 100, rows: 30 },
  props: { hasSurvey: false, isWorking: false, maxRows: 4, bodyColumns: 90, scroll: { offset: 0, bodyRows: 4 }, view: {} } } as any

// What the API reports for a request: 60k read from the cache, 20k written to it, 3k uncached in, 1k out (84k in all)
const usage = (over: Record<string, number> = {}) => ({ model: 'm', input_tokens: 3000, output_tokens: 1000, cache_read_input_tokens: 60000, cache_creation_input_tokens: 20000, ...over })
const WROTE_1H = usage({ ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 20000 })
const WROTE_5M = usage({ ephemeral_5m_input_tokens: 20000, ephemeral_1h_input_tokens: 0 })
const READ_ONLY = usage({ cache_creation_input_tokens: 0 })

const HOUR = 60 * MIN
const NOW = new Date(2026, 9, 5, 12, 0).getTime()

// The engine beneath the mod: session `s1` with a cost and no app tool, a model that answers each request with `reply.usage`,
// and the mod's store holding `saved` from earlier sessions
function world(on: any, saved: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: NOW })
  const reply: { usage: any } = { usage: null }
  const kv = new Map<string, unknown>(Object.entries(saved))
  on('store.get', (_: any, e: any) => ({ value: kv.get(e.key) })); on('store.set', (_: any, e: any) => { kv.set(e.key, e.value); return { value: undefined } })
  on('store.delete', (_: any, e: any) => { kv.delete(e.key); return { value: undefined } }); on('store.keys', () => ({ value: [...kv.keys()] }))
  on('session.id', () => ({ value: 's1' }))
  on('command.register', () => ({ value: undefined })); on('session.start', () => ({ cwd: '/w' })); on('session.measure', () => ({ changed: [] }))
  on('ui.render', () => ({ type: 'Text', props: {}, children: [''] })); on('ui.status', () => ({ value: undefined })); on('ui.toast', () => ({ value: undefined }))
  on('mcp.call', () => ({ deny: 'not connected' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [], cost: { usd: 1.234 } } }))
  on('turn.step', async function* (_: any, e: any) { return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: reply.usage } })
  return { clock, reply, kv }
}

// One model request, on the main conversation unless an agent's id is given
async function request($: any, w: ReturnType<typeof world>, u: any, agentId?: string) {
  w.reply.usage = u
  const stream = $.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1, ...(agentId ? { agentId } : {}) })
  for await (const _ of stream) { /* no chunks */ }
  await w.clock.settle()
}

async function started($: any) {
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/w' })
  return $.ui.mount(BAND)
}

test('before any request the band shows no cache segment', async ($, on) => {
  world(on)
  const ui = await started($)
  expect(await ui.find({ type: 'Text', text: '$1.23' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /cache/ })).toBeUndefined()
})

test('a request that wrote a one-hour entry shows the cache warm with the minutes left', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_1H)
  expect(await ui.find({ type: 'Text', text: /^● cache 60m$/ })).toBeDefined()
  await w.clock.advance(13 * MIN)
  const warm: any = await ui.find({ type: 'Text', text: /^● cache 47m$/ })
  expect(warm).toBeDefined()
  expect(warm.props.color).toBeUndefined()
})

test('a request that wrote a five-minute entry counts down from five minutes', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_5M)
  expect(await ui.find({ type: 'Text', text: /^● cache 5m$/ })).toBeDefined()
})

test('a write that names no lifetime is counted as five minutes', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, usage())
  expect(await ui.find({ type: 'Text', text: /^● cache 5m$/ })).toBeDefined()
})

test('with under a fifth of the lifetime left the segment turns yellow', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_5M)
  await w.clock.advance(4 * MIN + 15 * 1000)
  const late: any = await ui.find({ type: 'Text', text: /^● cache <1m$/ })
  expect(late).toBeDefined()
  expect(late.props.color).toBe('yellow')
})

test('once the lifetime has passed the band says cold, with the tokens the next request re-caches', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_5M)
  await w.clock.advance(5 * MIN + 15 * 1000)
  expect(await ui.find({ type: 'Text', text: /^○ cache cold · 84k to re-cache$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /●/ })).toBeUndefined()
})

test('a new request warms a cold cache again', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_5M)
  await w.clock.advance(10 * MIN)
  await request($, w, WROTE_5M)
  expect(await ui.find({ type: 'Text', text: /^● cache 5m$/ })).toBeDefined()
})

test('a request that only read the cache renews it for the lifetime of the last write', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_1H)
  await w.clock.advance(20 * MIN)
  await request($, w, READ_ONLY)
  expect(await ui.find({ type: 'Text', text: /^● cache 60m$/ })).toBeDefined()
})

test("a subagent's request does not reset the main conversation's clock", async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_5M)
  await w.clock.advance(3 * MIN)
  await request($, w, WROTE_5M, 'agent-1')
  expect(await ui.find({ type: 'Text', text: /^● cache 2m$/ })).toBeDefined()
})

test('a request that neither read nor wrote the cache shows no cache segment', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, usage({ cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }))
  expect(await ui.find({ type: 'Text', text: /cache/ })).toBeUndefined()
})

test('a request that got no response leaves the cache reading as it was', async ($, on) => {
  const w = world(on)
  const ui = await started($)
  await request($, w, WROTE_1H)
  await w.clock.advance(10 * MIN)
  await request($, w, null)
  expect(await ui.find({ type: 'Text', text: /^● cache 50m$/ })).toBeDefined()
})

test('each request saves the reading under the session, for the next time it is opened', async ($, on) => {
  const w = world(on)
  await started($)
  await request($, w, WROTE_1H)
  expect(w.kv.get('cache:s1')).toEqual({ at: NOW, ttlMs: HOUR, tokens: 84000 })
})

test('a session reopened inside the lifetime shows the saved reading at once, and it keeps counting down', async ($, on) => {
  const w = world(on, { 'cache:s1': { at: NOW - 13 * MIN, ttlMs: HOUR, tokens: 84000 } })
  const ui = await started($)
  expect(await ui.find({ type: 'Text', text: /^● cache 47m$/ })).toBeDefined()
  await w.clock.advance(10 * MIN)
  expect(await ui.find({ type: 'Text', text: /^● cache 37m$/ })).toBeDefined()
})

test('a session reopened after the lifetime says cold before any request', async ($, on) => {
  world(on, { 'cache:s1': { at: NOW - 2 * HOUR, ttlMs: HOUR, tokens: 84000 } })
  const ui = await started($)
  expect(await ui.find({ type: 'Text', text: /^○ cache cold · 84k to re-cache$/ })).toBeDefined()
})

test("another session's saved reading is not shown", async ($, on) => {
  world(on, { 'cache:s2': { at: NOW - 13 * MIN, ttlMs: HOUR, tokens: 84000 } })
  const ui = await started($)
  expect(await ui.find({ type: 'Text', text: /cache/ })).toBeUndefined()
})

test('a saved reading of another shape is ignored', async ($, on) => {
  world(on, { 'cache:s1': { at: 'yesterday', ttl: 5 } })
  const ui = await started($)
  expect(await ui.find({ type: 'Text', text: '$1.23' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /cache/ })).toBeUndefined()
})

test('a request with caching off forgets the saved reading', async ($, on) => {
  const w = world(on, { 'cache:s1': { at: NOW - 13 * MIN, ttlMs: HOUR, tokens: 84000 } })
  await started($)
  await request($, w, usage({ cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }))
  expect(w.kv.has('cache:s1')).toBe(false)
})

test('readings are kept for the 200 sessions saved last, and nothing else in the store is touched', async ($, on) => {
  const old: Record<string, unknown> = { history: { cycleStart: 0, samples: [] } }
  for (let i = 0; i < 205; i++) old[`cache:old${i}`] = { at: i, ttlMs: HOUR, tokens: 1 }
  const w = world(on, old)
  await started($)
  expect(w.kv.has('cache:old0')).toBe(false)
  expect(w.kv.has('cache:old4')).toBe(false)
  expect(w.kv.has('cache:old5')).toBe(true)
  expect(w.kv.has('cache:old204')).toBe(true)
  expect(w.kv.has('history')).toBe(true)
})
