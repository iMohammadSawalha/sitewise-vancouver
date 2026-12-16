import { lines } from '../shared/lines.js'

// Keep provider output items on the server for the next function-call round.
// Forward only public answer text and explicit API-generated summaries.
export async function readResponse(response, emit) {
  if (!response.headers.get('content-type')?.includes('text/event-stream'))
    return response.json()
  let parts = []
  for await (const line of lines(response.body)) {
    if (line.startsWith('data:')) parts.push(line.slice(5).trimStart())
    if (line || !parts.length) continue
    const data = parts.join('\n')
    parts = []
    if (data === '[DONE]') break
    const event = JSON.parse(data)
    switch (event.type) {
      case 'response.output_text.delta':
        emit({ type: 'delta', text: event.delta })
        break
      case 'response.reasoning_summary_text.delta':
        emit({ type: 'summary', text: event.delta })
        break
      case 'response.reasoning_summary_text.done':
        emit({ type: 'summary', text: '\n' })
        break
      case 'response.completed':
        return event.response
      case 'response.failed':
      case 'response.incomplete':
      case 'error':
        throw Error('Luna could not finish this response. Please retry.')
    }
  }
  throw Error('The response stream was interrupted. Please retry.')
}
