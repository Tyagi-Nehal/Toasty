import test from 'node:test'
import assert from 'node:assert/strict'
import { accountLandingPath, pageFallback, previousAppLocation, readAppHistory, recordAppLocation, saveAppHistory } from '../src/lib/pageNavigation.js'

const member = { status: 'approved', clubId: 'test-club', excomRoles: [] }
const empty = () => ({ entries: [], index: -1 })
const location = (key, pathname) => ({ key, pathname })

test('Back follows in-app pushes, replacements, browser Back/Forward, and a new history branch', () => {
  let history = recordAppLocation(empty(), location('home', '/'), 'POP')
  history = recordAppLocation(history, location('club', '/register-club'), 'PUSH')
  history = recordAppLocation(history, location('president', '/register-president'), 'PUSH')
  assert.equal(previousAppLocation(history, 'president', null).pathname, '/register-club')
  history = recordAppLocation(history, location('club', '/register-club'), 'POP')
  assert.equal(previousAppLocation(history, 'club', null).pathname, '/')
  history = recordAppLocation(history, location('president', '/register-president'), 'POP')
  assert.equal(history.index, 2)
  history = recordAppLocation(history, location('redirect', '/dashboard'), 'REPLACE')
  assert.equal(history.entries.length, 3)
  assert.equal(previousAppLocation(history, 'redirect', member).pathname, '/register-club')
  history = recordAppLocation(history, location('club', '/register-club'), 'POP')
  history = recordAppLocation(history, location('signup', '/signup'), 'PUSH')
  assert.equal(history.entries.some((entry) => entry.key === 'redirect'), false)
  assert.equal(recordAppLocation(history, location('signup', '/signup'), 'PUSH'), history)
})

test('External arrivals and authentication redirects cannot send Back outside Toasty or into sign-in loops', () => {
  let history = recordAppLocation(empty(), location('direct', '/roles'), 'POP')
  assert.equal(previousAppLocation(history, 'direct', member), null)
  history = recordAppLocation(history, location('unknown', '/agenda'), 'POP')
  assert.equal(history.entries.length, 1)
  assert.equal(previousAppLocation(history, 'unknown', member), null)
  history = recordAppLocation(empty(), location('login', '/login'), 'POP')
  history = recordAppLocation(history, location('dashboard', '/dashboard'), 'PUSH')
  assert.equal(previousAppLocation(history, 'dashboard', member), null)
  assert.equal(previousAppLocation(history, 'not-yet-recorded', member), null)
})

test('Direct links have useful club, registration, member, and officer parents', () => {
  assert.equal(pageFallback('/register-president', null).to, '/register-club')
  assert.equal(pageFallback('/register-president', member).to, '/register-club')
  assert.equal(pageFallback('/dashboard', member).to, '/club/test-club')
  assert.equal(pageFallback('/roles', member).to, '/dashboard')
  assert.equal(pageFallback('/club/test-club', member).to, '/')
  assert.equal(pageFallback('/club/test-club', { ...member, status: 'pending' }).to, '/')
  for (const path of ['/attendance','/mom','/approvals','/renewals','/photo-upload','/poll-editor','/register-excom','/manage-pathways']) {
    assert.equal(pageFallback(path, member).to, '/excom-dashboard')
  }
})

test('a reload reuses the native history entry, including after Back and Forward', () => {
  const data = new Map()
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  let history = recordAppLocation(empty(), location('default', '/dashboard'), 'POP', 0)
  history = recordAppLocation(history, location('agenda', '/agenda'), 'PUSH', 1)
  history = recordAppLocation(history, location('roles', '/roles'), 'PUSH', 2)
  saveAppHistory(storage, history)

  const refreshed = recordAppLocation(readAppHistory(storage), location('roles', '/roles'), 'POP', 2)
  assert.equal(previousAppLocation(refreshed, 'roles', member)?.pathname, '/agenda')
  const back = recordAppLocation(refreshed, location('agenda', '/agenda'), 'POP', 1)
  assert.equal(previousAppLocation(back, 'agenda', member)?.pathname, '/dashboard')
  const forward = recordAppLocation(back, location('roles', '/roles'), 'POP', 2)
  assert.equal(previousAppLocation(forward, 'roles', member)?.pathname, '/agenda')

  const unrelated = recordAppLocation(readAppHistory(storage), location('roles', '/roles'), 'POP', 0)
  assert.equal(previousAppLocation(unrelated, 'roles', member), null)
  assert.deepEqual(readAppHistory({ getItem: () => '{' }), empty())
})

test('a gap in native browser history never uses the prior Toasty page as a browser Back target', () => {
  let history = recordAppLocation(empty(), location('dashboard', '/dashboard'), 'POP', 0)
  history = recordAppLocation(history, location('roles', '/roles'), 'PUSH', 2)
  assert.equal(previousAppLocation(history, 'roles', member), null)
})

test('club sections retain the page that opened club home through a reload', () => {
  const club = '/club/test-club'
  let history = recordAppLocation(empty(), location('home', '/'), 'POP', 0)
  history = recordAppLocation(history, location('club', club), 'PUSH', 1)
  history = recordAppLocation(history, location('story', club), 'PUSH', 2)
  history = recordAppLocation(history, location('mentors', club), 'REPLACE', 2)
  const reloaded = recordAppLocation(JSON.parse(JSON.stringify(history)), location('mentors', club), 'POP', 2)
  const previous = previousAppLocation(reloaded, 'mentors', member)
  assert.equal(previous?.pathname, '/')
  assert.equal(previous?.position, 0)

  history = recordAppLocation(reloaded, location('other-club', '/club/other-club'), 'PUSH', 3)
  assert.equal(previousAppLocation(history, 'other-club', member)?.key, 'mentors')
})

test('sign-in routes club members to Dashboard and accounts without a club dashboard to Invitations', () => {
  assert.equal(accountLandingPath(member), '/dashboard')
  assert.equal(accountLandingPath({ ...member, excomRoles: ['VPE', 'President'] }), '/dashboard')
  assert.equal(accountLandingPath({ ...member, clubId: null }), '/invitations')
  assert.equal(accountLandingPath({ status: 'guest', clubId: null }), '/invitations')
  assert.equal(accountLandingPath({ status: 'pending', clubId: 'test-club' }), '/invitations')
})
