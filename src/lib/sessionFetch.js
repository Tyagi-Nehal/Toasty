// Cache successful database reads in memory for this browser tab. Requests
// that can show live or invitation-scoped data keep their normal fetch path.
const cachedTables = new Set([
  'clubs', 'club_configurations', 'club_content_blocks', 'club_page_photos',
  'club_mentors', 'excom_appointments', 'excom_applications', 'excom_profiles',
  'member_signups', 'members', 'member_renewals', 'pathway_enrollments',
  'pathway_entries', 'pathway_history', 'feedback',
])
const clubMeetingTables = new Set(['meetings', 'meeting_role_assignments'])
const maxEntries = 100
const freshnessMs = 30_000

export function createSessionFetch(fetchRequest = globalThis.fetch.bind(globalThis)) {
  const responses = new Map()

  return async function sessionFetch(input, options) {
    const request = new Request(input, options)
    const url = new URL(request.url)
    const table = /^\/rest\/v1\/([^/]+)$/.exec(url.pathname)?.[1]
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (request.method === 'POST' && url.pathname.startsWith('/rest/v1/rpc/get_')) {
        return fetchRequest(request)
      }
      if (url.pathname === '/rest/v1/rpc/ensure_upcoming_club_meetings') {
        const result = await fetchRequest(request)
        if (result.ok && Number(await result.clone().json()) > 0) responses.clear()
        return result
      }
      responses.clear()
      try {
        return await fetchRequest(request)
      } finally {
        responses.clear()
      }
    }
    const clubMeetingRead = clubMeetingTables.has(table) && url.searchParams.get('club_id')?.startsWith('eq.')
    if ((!cachedTables.has(table) && !clubMeetingRead) || request.cache === 'no-store' || request.signal.aborted) {
      return fetchRequest(request)
    }

    // Includes the authorization header and request format, so a change of
    // login or club-scoped query can't reuse a different response.
    const key = JSON.stringify([request.method, request.url, [...request.headers]])
    const cached = responses.get(key)
    if (cached && cached.expires > Date.now()) return (await cached.response).clone()

    if (responses.size >= maxEntries) responses.delete(responses.keys().next().value)
    const response = fetchRequest(request)
    const entry = { response, expires: Date.now() + freshnessMs }
    responses.set(key, entry)
    try {
      const result = await response
      if (!result.ok && responses.get(key) === entry) responses.delete(key)
      return result.clone()
    } catch (error) {
      if (responses.get(key) === entry) responses.delete(key)
      throw error
    }
  }
}
