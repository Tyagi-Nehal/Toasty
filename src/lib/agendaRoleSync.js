import { numberedRole, speakerPairNumbers } from './speakerPairs.js'

// Older generated officer rows had no roleIds. Only recognize their original
// defaults; unrelated/manual rows must not be silently reassigned.
const legacyOfficers = [
  ['SAA', 'Sergeant At Arms Address', 'TM Durva S.', 'saa'],
  ['PO', 'Presiding Officer Address', 'TM Sarvajit S.', 'po'],
  ['PO', 'Presiding Officer Address + Poll Session', 'TM Sarvajit S.', 'po'],
]

export function syncAgendaRoleItems(items, named) {
  return items.map((item) => {
    if (item.manualNameOverride) return item
    const legacy = !item.roleIds?.length && legacyOfficers.find(([role, segment, name]) =>
      item.rolePlayer === role && item.segment === segment && item.name === name)
    const roleIds = legacy ? [legacy[3]] : item.roleIds
    if (!roleIds?.length) return item
    const name = roleIds.map(named).join('\n')
    return name === item.name && !legacy ? item : { ...item, roleIds, name }
  })
}

const evaluatorIntroduction = /^Toastmaster of the Day \+ Evaluator ([1-9]\d*) Introduction$/
const evaluatorGuidelines = 'Speech Guidelines'
const speechDelivery = 'Speech Delivery'
const speakerIntroduction = 'Toastmaster of the Day + Speaker Introduction'

// Older rows link the speech and guidelines directly to their roles. The
// generated TMOD introductions can be matched by their label or the next row.
function legacyPairRole(items, index) {
  const item = items[index]
  const roleId = item.roleIds?.length === 1 ? item.roleIds[0] : null
  const pair = roleId && numberedRole(roleId)
  if (pair?.kind === 'speaker') return roleId
  if (pair?.kind === 'evaluator') return `speaker-${pair.number}`
  if (item.rolePlayer === 'TMOD') {
    const evaluator = evaluatorIntroduction.exec(item.segment)
    if (evaluator) return `speaker-${evaluator[1]}`
  }

  // A previously overridden name can have no roleIds. Recover its pair only
  // if the surrounding rows still form a recognizable generated block.
  const isGuideline = item.rolePlayer === 'Evaluator' && item.segment === evaluatorGuidelines
  const isSpeakerIntro = item.rolePlayer === 'TMOD' && item.segment === speakerIntroduction
  const isDelivery = item.rolePlayer === 'Speaker' && item.segment === speechDelivery
  if (!isGuideline && !isSpeakerIntro && !isDelivery) return null
  const introIndex = isGuideline ? index + 1 : isSpeakerIntro ? index : index - 1
  const intro = items[introIndex]
  const delivery = items[introIndex + 1]
  if (intro?.rolePlayer !== 'TMOD' || intro.segment !== speakerIntroduction
    || delivery?.rolePlayer !== 'Speaker' || delivery.segment !== speechDelivery) return null

  const deliveryRole = delivery.roleIds?.[0]
  if (deliveryRole && numberedRole(deliveryRole)?.kind === 'speaker') return deliveryRole
  const guideline = items[introIndex - 1]
  if (guideline?.rolePlayer !== 'Evaluator' || guideline.segment !== evaluatorGuidelines) return null
  const evaluatorIntro = items[introIndex - 2]
  const evaluator = evaluatorIntro?.rolePlayer === 'TMOD' && evaluatorIntroduction.exec(evaluatorIntro.segment)
  if (evaluator) return `speaker-${evaluator[1]}`

  return null
}

export function syncAgendaSpeakerRows(items, roles) {
  const pairNumbers = speakerPairNumbers(Object.keys(roles))
  return items.flatMap((item, index) => {
    const speakerRoleId = item.speakerRoleId ?? legacyPairRole(items, index)
    const pair = typeof speakerRoleId === 'string' && numberedRole(speakerRoleId)
    if (pair?.kind !== 'speaker') return [item]

    const slot = pair.number
    const evaluatorRoleId = `evaluator-${slot}`
    // Legacy agendas may include a standalone evaluator. Its guidelines
    // remain independent if the meeting still has that evaluator.
    if (!roles[speakerRoleId] && !(item.roleIds?.includes(evaluatorRoleId) && roles[evaluatorRoleId])) return []

    const introduction = evaluatorIntroduction.exec(item.segment)
    const number = pairNumbers.get(slot)
    const segment = introduction ? `Toastmaster of the Day + Evaluator ${number} Introduction` : item.segment
    if (item.speakerRoleId === speakerRoleId && segment === item.segment) return [item]
    return [{ ...item, speakerRoleId, segment }]
  })
}
