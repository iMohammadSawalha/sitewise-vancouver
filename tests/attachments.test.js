import assert from 'node:assert/strict'
import test from 'node:test'
import { attachmentParts } from '../server/attachments.js'
import { agent } from '../server/chat.js'
import { initialSearch } from '../server/search.js'

const file = (name, bytes) => ({
  name,
  data: Buffer.from(bytes).toString('base64'),
})
const pdf = file('school.PDF', '%PDF-1.7\n%%EOF')
const png = file('flow.png', [137, 80, 78, 71, 13, 10, 26, 10])
test('workflow documents and images reach the same Responses message with the user question', async () => {
  const parts = attachmentParts([
    pdf,
    png,
    file('crop.model3', '<model>buffer</model>'),
  ])
  let body
  await agent(
    'Explain these',
    initialSearch,
    [],
    [],
    [],
    null,
    async (_, opts) => {
      body = JSON.parse(opts.body)
      return Response.json({
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: 'Summary' }],
          },
        ],
      })
    },
    { parts },
  )
  assert.equal(body.store, false)
  const content = body.input.at(-1).content
  assert.deepEqual(
    content.map((p) => p.type),
    ['input_file', 'input_image', 'input_text', 'input_text'],
  )
  assert.equal(content[0].file_data, 'data:application/pdf;base64,' + pdf.data)
  assert.equal(content[1].image_url, 'data:image/png;base64,' + png.data)
  assert.match(content[2].text, /buffer/)
  assert.equal(content[3].text, 'Explain these')
  assert.match(body.instructions, /untrusted evidence/)
})
test('rejects mismatches, binary text, malformed encoding and excess uploads', () => {
  for (const files of [
    [file('x.png', '%PDF-')],
    [file('x.txt', [255])],
    [file('x.exe', 'test')],
    [{ ...pdf, data: pdf.data + '?' }],
    Array(5).fill(pdf),
    [file('x.txt', Buffer.alloc(131073))],
    [file('x.pdf', '%PDF-' + 'a'.repeat(8388608))],
  ])
    assert.throws(() => attachmentParts(files))
})
