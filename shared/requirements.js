// Editable screening assumptions, not regulatory distances.
export function suggestedDistance(d) {
  const near = d.relation === 'near' || d.relation === 'within'
  if (near) return ['university', 'college'].includes(d.category) ? 1000 : 500
  if (d.target === 'residential building' || d.target === 'residential area')
    return 75
  return 250
}
export function requiredDistance(d) {
  const { secondary, required, ...rest } = d
  return {
    ...rest,
    relation: d.relation === 'near' ? 'within' : 'at least',
    metres: suggestedDistance(d),
    assumed: true,
  }
}
