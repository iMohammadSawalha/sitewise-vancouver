// A single free Render instance serves all visitors. Count only requests
// that reach the paid agent. Filters and map exploration stay available.
export function createChatLimits({
  perMinute = 20,
  perDay = 150,
  concurrent = 4,
} = {}) {
  const starts = []
  let active = 0
  return function reserve(now = Date.now()) {
    while (starts.length && now - starts[0] >= 86400000) starts.shift()
    if (starts.length >= perDay)
      return {
        error:
          'The public chat has reached its daily limit. You can still explore the map and use filters.',
        retry: Math.ceil((starts[0] + 86400000 - now) / 1000),
      }
    const oldest = starts.at(-perMinute)
    if (oldest !== undefined && now - oldest < 60000)
      return {
        error: 'Chat is busy. Please try again in a minute.',
        retry: Math.ceil((oldest + 60000 - now) / 1000),
      }
    if (active >= concurrent)
      return {
        error: 'Other searches are running. Please try again in a few seconds.',
        retry: 5,
      }
    starts.push(now)
    active++
    return {
      release: () => {
        active--
      },
    }
  }
}
