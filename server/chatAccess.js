import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const lifetime = 12 * 60 * 60
const digest = (value) => createHash('sha256').update(value).digest()
const cookieName = 'sitewise_access'
const cookieValue = (cookie) =>
  cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1)

// Store only opaque browser grants, never the submitted code or a user profile.
export function createChatAccess(code, secure = true) {
  const expected = code ? digest(code) : null
  const grants = new Map()
  const failures = []
  function status(cookie, now = Date.now()) {
    const expires = grants.get(cookieValue(cookie)) ?? 0
    return { enabled: !!expected, until: expires > now ? expires : 0 }
  }
  function update(cookie, input, now = Date.now()) {
    if (!expected) return { status: 404, error: 'Access codes are disabled.' }
    for (const [id, expiry] of grants) if (expiry <= now) grants.delete(id)
    const clear = input === null
    if (!clear) {
      while (failures.length && failures[0] <= now - 60000) failures.shift()
      if (failures.length >= 15)
        return {
          status: 429,
          error: 'Too many code attempts. Try again in a minute.',
        }
      if (
        typeof input !== 'string' ||
        !timingSafeEqual(digest(input.trim()), expected)
      ) {
        failures.push(now)
        return { status: 403, error: 'That access code is incorrect.' }
      }
    }
    grants.delete(cookieValue(cookie))
    const id = clear ? '' : randomBytes(32).toString('hex')
    if (!clear) grants.set(id, now + lifetime * 1000)
    const token = cookieName + '=' + id
    return {
      status: 200,
      access: status(token, now),
      cookie:
        token +
        '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
        (clear ? 0 : lifetime) +
        (secure ? '; Secure' : ''),
    }
  }
  return { status, update }
}
