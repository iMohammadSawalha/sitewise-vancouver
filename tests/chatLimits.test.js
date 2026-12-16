import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createChatLimits } from '../server/chatLimits.js'

test('chat capacity recovers after completion and rejected attempts use no quota', () => {
  const take = createChatLimits({ concurrent: 1, perMinute: 2, perDay: 3 })
  const one = take(0)
  assert.equal(take(0).retry, 5)
  one.release()
  take(1000).release()
  assert.equal(take(2000).retry, 58)
  take(60000).release()
  assert.equal(take(61000).retry, 86339)
  take(86400000).release()
})
