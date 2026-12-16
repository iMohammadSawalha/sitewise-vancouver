import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createChatAccess } from '../server/chatAccess.js'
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

test('a browser grant expires, can be revoked and is independent of public quota', () => {
  const access = createChatAccess('test-only')
  const now = 1_000_000
  assert.equal(access.update('', 'wrong', now).status, 403)
  const issued = access.update('', 'test-only', now)
  assert.equal(issued.status, 200)
  assert.match(
    issued.cookie,
    /HttpOnly; SameSite=Strict; Max-Age=43200; Secure/,
  )
  assert.ok(!issued.cookie.includes('test-only'))
  const cookie = issued.cookie.split(';')[0]
  assert.equal(
    access.status('other=value; ' + cookie, now).until,
    now + 43200000,
  )
  assert.equal(access.status('', now).until, 0)
  assert.equal(access.status(cookie, now + 43200001).until, 0)
  const cleared = access.update(cookie, null, now + 1)
  assert.ok(cleared.cookie.includes('Max-Age=0'))
  assert.equal(access.status(cookie, now + 2).until, 0)
  assert.equal(createChatAccess('').update('', '', now).status, 404)
})
