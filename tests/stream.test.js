import test from 'node:test'
import assert from 'node:assert/strict'
import { readResponse } from '../server/stream.js'
import { agent } from '../server/chat.js'
import { initialSearch } from '../server/search.js'

function events(...items) {
  const bytes = Buffer.from(
    items
      .map(
        (e) =>
          'event: ' + e.type + '\r\ndata: ' + JSON.stringify(e) + '\r\n\r\n',
      )
      .join(''),
  )
  return new Response(
    new ReadableStream({
      start(c) {
        // Force split delimiters, JSON and multibyte characters.
        for (let i = 0; i < bytes.length; i += 2)
          c.enqueue(bytes.subarray(i, i + 2))
        c.close()
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } },
  )
}
const complete = (...output) => ({
  type: 'response.completed',
  response: { output },
})
test('streamed tool rounds publish only public summaries and text before completion', async () => {
  const received = []
  const emitted = (e) => received.push(e)
  const summary = 'Checking café locations 🗺️'
  const answer = 'First choice – Joyce St'
  const tool = {
    type: 'function_call',
    name: 'rank_sites',
    arguments: '{"business":"Coffee shop"}',
    call_id: 'abc',
  }
  const requests = []
  const provider = async (url, { body }) => {
    const data = JSON.parse(body)
    requests.push(data)
    assert.equal(data.stream, true)
    assert.equal(data.store, false)
    if (requests.length === 1)
      return events(
        { type: 'response.reasoning_summary_text.delta', delta: summary },
        { type: 'response.reasoning_text.delta', delta: 'excluded' },
        complete({ type: 'reasoning', encrypted_content: 'opaque' }, tool),
      )
    assert.equal(data.input.at(-1).call_id, 'abc')
    assert.deepEqual(received, [
      { type: 'phase', phase: 'start' },
      { type: 'summary', text: summary },
      { type: 'phase', phase: 'review' },
    ])
    return events(
      { type: 'response.output_text.delta', delta: answer },
      complete({
        type: 'message',
        content: [{ type: 'output_text', text: answer }],
      }),
    )
  }
  const result = await agent(
    'Coffee shop',
    initialSearch,
    [],
    [],
    [],
    async (name, args) => {
      assert.equal(name, 'rank_sites')
      assert.equal(args.business, 'Coffee shop')
      return { results: [] }
    },
    provider,
    { emit: emitted },
  )
  assert.equal(result.reply, answer)
  assert.deepEqual(received.at(-1), { type: 'delta', text: answer })
  assert.equal(JSON.stringify(received).includes('opaque'), false)
})
test('a partial stream must not commit a successful turn', async () => {
  const partial = { type: 'response.output_text.delta', delta: 'Part' }
  await assert.rejects(
    readResponse(events(partial), () => {}),
    /interrupted/,
  )
  for (const type of ['response.failed', 'response.incomplete', 'error']) {
    await assert.rejects(
      readResponse(events(partial, { type }), () => {}),
      /finish/,
    )
  }
})
test('cancellation prevents additional model calls', async () => {
  const abort = new AbortController()
  let requests = 0
  await assert.rejects(
    agent(
      'Coffee shop',
      initialSearch,
      [],
      [],
      [],
      async () => {
        abort.abort()
        return {}
      },
      async () => {
        requests++
        return events(
          complete({
            type: 'function_call',
            name: 'rank_sites',
            arguments: '{"business":"Coffee shop"}',
            call_id: 'a',
          }),
        )
      },
      { emit: () => {}, signal: abort.signal },
    ),
    { name: 'AbortError' },
  )
  assert.equal(requests, 1)
})
