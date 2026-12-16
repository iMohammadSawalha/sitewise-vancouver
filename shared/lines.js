// HTTP chunks can split both UTF-8 characters and event delimiters.
export async function* lines(body) {
  const decoder = new TextDecoder()
  let pending = ''
  for await (const chunk of body) {
    const pieces = (pending + decoder.decode(chunk, { stream: true })).split(
      '\n',
    )
    pending = pieces.pop()
    for (const line of pieces) yield line.replace(/\r$/, '')
  }
  pending += decoder.decode()
  if (pending) yield pending.replace(/\r$/, '')
}
