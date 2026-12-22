import { numberedRole, speakerPairNumbers } from './speakerPairs.js'

// Older generated officer rows had no roleIds. Only recognize their original
// defaults; unrelated/manual rows must not be silently reassigned.
const legacyOfficers = [
  ['SAA', 'Sergeant At Arms Address', 'TM Durva S.', 'saa'],
  ['PO', 'Presiding Officer Address', 'TM Sarvajit S.', 'po'],
  ['PO', 'Presiding Officer Address + Poll Session', 'TM Sarvajit S.', 'po'],
]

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

const taglLabels = {
  ge: ['GE', 'General Evaluator + TAGL Team Introduction'],
  timer: ['TIMER', 'Timer'],
  'ah-counter': ['AH COUNTER', 'Ah Counter'],
  grammarian: ['GRAMMARIAN', 'Grammarian'],
  listener: ['LISTENER', 'Listener'],
}

const tmodAddress = 'Toastmaster of the Day Address'
const geOpening = `${tmodAddress} + General Evaluator Introduction`
const legacyIntroductions = {
  'Table Topic Master Introduction by TMOD': 'ttm',
  'Toastmaster Of The Day + GE Introduction': 'ge',
}
const legacyRoleRows = [
  ...legacyOfficers.map(([label, segment, , id]) => [label, segment, id]),
  ['TMOD', tmodAddress, 'tmod'],
  ['TMOD', geOpening, 'tmod'],
  ['TMOD', 'Toastmaster of the Day', 'tmod'],
  ['TMOD', 'Table Topic Master Introduction by TMOD', 'tmod'],
  ['TMOD', 'Toastmaster Of The Day + GE Introduction', 'tmod'],
  ['TTM', 'Table Topics Session', 'ttm'],
  ['GE', 'General Evaluation Session', 'ge'],
]

export function taglFields(roleIds) {
  return {
    segment: roleIds.map((id) => taglLabels[id][1]).join('\n'),
    rolePlayer: roleIds.map((id) => taglLabels[id][0]).join('\n'),
  }
}

function taglIds(item) {
  const ids = item.rolePlayer?.split('\n').map((line) =>
    Object.keys(taglLabels).find((id) => taglLabels[id][0] === line))
  if (!ids?.length || ids.includes(undefined)) return []
  const { segment } = taglFields(ids)
  const oldSegment = ids.includes('ge') ? segment : `${taglLabels.ge[1]}\n${segment}`
  return item.tagl || item.segment === segment || item.segment === oldSegment ? ids : []
}

function linkedRoles(item) {
  if (item.roleIds?.length) return item.roleIds
  if (!item.manualNameOverride) {
    const legacy = legacyOfficers.find(([label, segment, name]) =>
      item.rolePlayer === label && item.segment === segment && item.name === name)
    return legacy ? [legacy[3]] : []
  }
  const tagl = taglIds(item)
  if (tagl.length) return tagl
  const legacy = legacyRoleRows.find(([label, segment]) => item.rolePlayer === label && item.segment === segment)
  if (legacy) return [legacy[2]]
  if (item.speakerRoleId && item.rolePlayer === 'Speaker') return [item.speakerRoleId]
  if (item.speakerRoleId && item.rolePlayer === 'Evaluator') return [item.speakerRoleId.replace('speaker-', 'evaluator-')]
  if (item.speakerRoleId && item.rolePlayer === 'TMOD') return ['tmod']
  return []
}

export function agendaRoleIds(items) {
  return items.find((item) => Array.isArray(item.agendaRoleIds))?.agendaRoleIds ?? [...new Set(items.flatMap(linkedRoles))]
}

function rowKey(item) {
  if (item.tagl || taglIds(item).length) return 'tagl'
  if (item.segment === tmodAddress || item.segment === geOpening) return 'tmod-opening'
  return JSON.stringify([item.speakerRoleId, item.segment, linkedRoles(item)])
}

export function reconcileAgendaRows(items, roles, named, template, added, insertRow) {
  const addedRoles = new Set(added)
  const previousRoles = agendaRoleIds(items)
  const updated = syncAgendaSpeakerRows(items, roles).flatMap((item) => {
    const oldIds = linkedRoles(item)
    if (!oldIds.length) return [item]
    const introduced = item.introducedRoleId ?? (oldIds.includes('tmod') && Object.hasOwn(legacyIntroductions, item.segment)
      ? legacyIntroductions[item.segment] : null)
    if (introduced && !Object.hasOwn(roles, introduced)) return []
    const activeIds = oldIds.filter((id) => Object.hasOwn(roles, id))
    const tagl = item.tagl || taglIds(item).length > 0
    const ids = tagl && added.some((id) => Object.hasOwn(taglLabels, id))
      ? Object.keys(taglLabels).filter((id) => activeIds.includes(id) || addedRoles.has(id))
      : activeIds
    if (!ids.length) return []
    const oldNames = (item.name ?? '').split('\n')
    const linksChanged = ids.length !== oldIds.length || ids.some((id, index) => id !== oldIds[index])
    const nameForRole = (id) => item.manualNameOverride && oldIds.includes(id)
      ? oldNames[oldIds.indexOf(id)] ?? '' : named(id)
    const name = item.manualNameOverride && !linksChanged ? item.name : ids.map(nameForRole).join('\n')
    let { segment, rolePlayer } = item
    if (tagl && linksChanged) ({ segment, rolePlayer } = taglFields(ids))
    else if (linksChanged && ids.length < oldIds.length) {
      const retain = (value) => {
        const lines = (value ?? '').split('\n')
        return lines.length === oldIds.length ? ids.map((id) => lines[oldIds.indexOf(id)]).join('\n') : value
      }
      segment = retain(segment)
      rolePlayer = retain(rolePlayer)
    }
    if (segment === geOpening || (segment === tmodAddress && addedRoles.has('ge'))) {
      segment = roles.ge ? geOpening : tmodAddress
    }
    if (!linksChanged && item.roleIds?.length && name === item.name && segment === item.segment && rolePlayer === item.rolePlayer) return [item]
    return [{ ...item, roleIds: ids, name, segment, rolePlayer }]
  })

  let addedMinutes = 0
  if (added.length) {
    const order = template.map(rowKey)
    const present = new Set(updated.map(rowKey))
    for (const [index, item] of template.entries()) {
      const key = order[index]
      if (present.has(key) || ![...linkedRoles(item), item.speakerRoleId, item.introducedRoleId].some((id) => addedRoles.has(id))) continue
      const next = updated.findIndex((row) => order.indexOf(rowKey(row)) > index)
      const closing = updated.findLastIndex((row) => row.segment === 'Networking')
      const position = next < 0 ? (closing > 0 ? closing : updated.length) : next
      addedMinutes += insertRow(updated, position, item)
      present.add(key)
    }
  }

  const currentRoles = Object.keys(roles)
  if (updated.length && (!updated[0].agendaRoleIds || currentRoles.length !== previousRoles.length
    || currentRoles.some((id) => !previousRoles.includes(id)))) {
    const oldMarker = updated.findIndex((row) => Array.isArray(row.agendaRoleIds))
    if (oldMarker > 0) {
      const { agendaRoleIds: _oldRoles, ...row } = updated[oldMarker]
      updated[oldMarker] = row
    }
    updated[0] = { ...updated[0], agendaRoleIds: currentRoles }
  }
  return { items: updated, addedMinutes }
}
