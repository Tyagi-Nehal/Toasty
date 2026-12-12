export const AGENDA_SEGMENTS = [
  ['openingNetworking', 'Opening networking', 15],
  ['saaAddress', 'Sergeant At Arms address', 3],
  ['presidingAddress', 'Presiding Officer address', 4],
  ['tmodOpening', 'TMOD address + GE introduction', 4],
  ['taglIntroduction', 'General Evaluator + TAGL team introduction', 5],
  ['evaluatorIntroduction', 'TMOD + evaluator introduction (per speaker)', 1],
  ['speechGuidelines', 'Speech guidelines (per speaker)', 1],
  ['speakerIntroduction', 'TMOD + speaker introduction (per speaker)', 1],
  ['speechDelivery', 'Speech delivery (per speaker)', 8],
  ['tableTopicsIntroduction', 'Table Topic Master introduction', 1],
  ['tableTopics', 'Table Topics session', 30],
  ['geIntroduction', 'TMOD + GE introduction before evaluations', 6],
  ['generalEvaluation', 'General Evaluation session', 28],
  ['tmodClosing', 'TMOD closing', 5],
  ['presidingClosing', 'Presiding Officer address + poll session', 10],
  ['closingNetworking', 'Closing networking', 10],
].map(([key, label, minutes]) => ({ key, label, minutes }))

export const DEFAULT_AGENDA_DURATIONS = Object.fromEntries(AGENDA_SEGMENTS.map(({ key, minutes }) => [key, minutes]))
export function isAgendaDurations(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === AGENDA_SEGMENTS.length
    && AGENDA_SEGMENTS.every(({ key }) => Number.isInteger(value[key]) && value[key] >= 1 && value[key] <= 180)
}
export function agendaDurations(value) {
  return isAgendaDurations(value) ? { ...value } : { ...DEFAULT_AGENDA_DURATIONS }
}
