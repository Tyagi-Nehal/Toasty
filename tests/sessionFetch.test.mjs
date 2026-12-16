import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSessionFetch } from '../src/lib/sessionFetch.js'

test('session fetch deduplicates reads, isolates identities and refreshes live data or writes', async () => {
  let calls = 0
  const fetch = createSessionFetch(async () => Response.json(++calls))
  const roster = 'https://example.invalid/rest/v1/members?club_id=eq.club-a'
  const agenda = 'https://example.invalid/rest/v1/agendas?meeting_id=eq.1'
  async function read(url, authorization = 'member-a') {
    return (await fetch(url, { headers: { authorization } })).json()
  }

  assert.deepEqual(await Promise.all([read(roster), read(roster)]), [1, 1])
  assert.equal(await read(roster, 'member-b'), 2)
  assert.equal(await read(agenda), 3)
  assert.equal(await read(agenda), 4)
  assert.equal(await read('https://example.invalid/rest/v1/meetings?id=in.(1)'), 5)
  assert.equal(await read('https://example.invalid/rest/v1/meetings?id=in.(1)'), 6)
  await fetch(roster, { method: 'PATCH' })
  assert.equal(await read(roster), 8)
})
