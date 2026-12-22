import { numberedRole, speakerPairNumbers } from '../lib/speakerPairs.js'

// The static catalog supplies common labels; configured role boards are dynamic.
export const CATALOG_SPEAKER_SLOTS = 8
export const DEFAULT_SPEAKER_COUNT = 3

export function isSpeakerCount(count) {
  return Number.isSafeInteger(count) && count >= 1 && count <= 2147483647
}

export const roleCatalog = [
  {
    id: 'saa',
    name: 'Sergeant at Arms',
    description: 'Opens the meeting and manages the room/logistics.',
  },
  {
    id: 'po',
    name: 'Presiding Officer',
    description: 'Opens and closes the meeting and handles club business.',
  },
  {
    id: 'tmod',
    name: 'Toastmaster of the Day',
    description: 'Hosts and runs the meeting from start to finish.',
  },
  {
    id: 'ge',
    name: 'General Evaluator',
    description: 'Evaluates the meeting as a whole and leads the evaluation team.',
  },
  {
    id: 'ttm',
    name: 'Table Topics Master',
    description: 'Runs the impromptu speaking segment.',
  },
  // Interleaved (Speaker 1, Evaluator 1, Speaker 2, Evaluator 2, ...)
  // rather than every speaker followed by every evaluator — a speaker/
  // evaluator pair belongs together in the role list, matching how
  // they're actually paired up on the agenda.
  ...Array.from({ length: CATALOG_SPEAKER_SLOTS }, (_, i) => [
    {
      id: `speaker-${i + 1}`,
      name: `Prepared Speaker ${i + 1}`,
      description: 'Delivers a prepared speech project.',
    },
    {
      id: `evaluator-${i + 1}`,
      name: `Individual Evaluator ${i + 1}`,
      description: `Evaluates Prepared Speaker ${i + 1}'s speech.`,
    },
  ]).flat(),
  {
    id: 'timer',
    name: 'Timer',
    description: 'Tracks and signals speech durations.',
  },
  {
    id: 'ah-counter',
    name: 'Ah-Counter',
    description: 'Counts filler words and verbal tics.',
  },
  {
    id: 'grammarian',
    name: 'Grammarian',
    description: 'Tracks language use and presents the Word of the Day.',
  },
  {
    id: 'listener',
    name: 'Listener',
    description: 'Actively listens and shares takeaways at the end of the meeting.',
  },
]

// Each new meeting gets exactly the configured number of paired slots.
// Per-meeting additions/removals remain available in Role Management.
export function getDefaultMeetingRoleIds(speakerCount = DEFAULT_SPEAKER_COUNT) {
  if (!isSpeakerCount(speakerCount)) throw new Error('Choose a positive whole number of speakers.')
  return roleCatalog.flatMap(({ id }) => {
    if (id === 'speaker-1') return Array.from({ length: speakerCount }, (_, index) => [`speaker-${index + 1}`, `evaluator-${index + 1}`]).flat()
    return /^(speaker|evaluator)-/.test(id) ? [] : [id]
  })
}

export const DEFAULT_ROLE_IDS = getDefaultMeetingRoleIds()

export function getRoleDefinition(roleId, pairNumbers) {
  const role = numberedRole(roleId)
  if (!role) return roleCatalog.find((entry) => entry.id === roleId) ?? null
  const number = pairNumbers?.get(role.number) ?? role.number
  return role.kind === 'speaker'
    ? { id: roleId, name: `Prepared Speaker ${number}`, description: 'Delivers a prepared speech project.' }
    : { id: roleId, name: `Individual Evaluator ${number}`, description: `Evaluates Prepared Speaker ${number}'s speech.` }
}

export function meetingRoleDefinitions(roleIds) {
  const ids = new Set(roleIds)
  const pairNumbers = speakerPairNumbers(roleIds)
  const pairs = roleIds.filter((id) => numberedRole(id)).sort((a, b) => {
    const left = numberedRole(a), right = numberedRole(b)
    return pairNumbers.get(left.number) - pairNumbers.get(right.number) || (left.kind === 'speaker' ? -1 : 1)
  }).map((id) => getRoleDefinition(id, pairNumbers))
  const firstPair = roleCatalog.findIndex((role) => numberedRole(role.id))
  const known = [...roleCatalog.slice(0, firstPair), ...pairs,
    ...roleCatalog.slice(firstPair).filter((role) => !numberedRole(role.id))]
    .filter((role) => ids.has(role.id))
  const knownIds = new Set(known.map((role) => role.id))
  return [...known, ...roleIds.filter((id) => !knownIds.has(id)).map((id) => ({ id, name: id, description: 'Custom role' }))]
}
