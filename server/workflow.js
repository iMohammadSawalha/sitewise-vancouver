import { z } from 'zod'

const text = z.string().trim().min(1)
const node = z.object({
  kind: z.enum(['input', 'operation', 'output']),
  label: text
    .max(70)
    .describe('Short step label in the user language. Include key thresholds.'),
  detail: text
    .max(380)
    .describe(
      'Explain the data or operation, units and parameters. Include the source page when known.',
    ),
  from: z
    .array(z.number().int().positive())
    .max(15)
    .describe(
      'One-based numbers of earlier nodes feeding this step. Empty for inputs only.',
    ),
})
export const showWorkflow = [
  'Draw a visual GIS workflow in the reply. Use for uploaded workflows and requests for diagrams, plans or changes to previous workflows. One call per distinct workflow. Does not execute any steps.',
  {
    title: text.max(100),
    nodes: z
      .array(node)
      .min(2)
      .max(60)
      .describe(
        'List inputs first and order steps so dependencies always refer backward. Include intermediate results, branches and final outputs.',
      ),
  },
  ({ title, nodes }) => {
    const used = new Set()
    for (const [i, n] of nodes.entries()) {
      if (
        (n.kind === 'input') !== !n.from.length ||
        n.from.some((parent) => parent > i)
      )
        throw Error(
          'Invalid workflow connections. Use 1-based earlier nodes, and empty from only for inputs.',
        )
      n.from.forEach((parent) => used.add(parent))
    }
    if (nodes.some((n, i) => n.kind !== 'output' && !used.has(i + 1)))
      throw Error(
        'Invalid workflow connections. Connect all branches to an output.',
      )
    return { title, nodes }
  },
]
