export const ADD_SPEAKER_VALUE = '__add_speaker__'

export function numberedRole(roleId) {
  const match = roleId.match(/^(speaker|evaluator)-([1-9]\d*)$/)
  if (!match || !Number.isSafeInteger(Number(match[2]))) return null
  return { kind: match[1], number: Number(match[2]) }
}

// The suffix identifies the stored assignment and its evaluation files.
export function speakerPairNumbers(roleIds) {
  const roles = roleIds.map(numberedRole).filter(Boolean)
  const speakers = roles.filter(({ kind }) => kind === 'speaker').map(({ number }) => number).sort((a, b) => a - b)
  const speakerSlots = new Set(speakers)
  const standaloneEvaluators = roles.filter(({ kind, number }) => kind === 'evaluator' && !speakerSlots.has(number))
    .map(({ number }) => number).sort((a, b) => a - b)
  return new Map([...new Set([...speakers, ...standaloneEvaluators])].map((slot, index) => [slot, index + 1]))
}

export function pairRoleIds(speakerId) {
  const role = numberedRole(speakerId)
  return role?.kind === 'speaker' ? [speakerId, `evaluator-${role.number}`] : [speakerId]
}

export function pairAssignmentSnapshot(roles, speakerId) {
  return Object.fromEntries(pairRoleIds(speakerId).filter((id) => roles[id]).map((id) => {
    const entry = roles[id]
    return [id, { status: entry.status, name: entry.takenBy ?? null, email: entry.takenByEmail ?? null }]
  }))
}

export function evaluatorManagedWithSpeaker(roleId, roles) {
  const role = numberedRole(roleId)
  return role?.kind === 'evaluator' && Boolean(roles[`speaker-${role.number}`])
}
