import test from 'node:test'
import assert from 'node:assert/strict'
import { pageFallback, previousAppLocation, recordAppLocation } from '../src/lib/pageNavigation.js'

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

test('External arrivals, reloads, and authentication redirects cannot send Back outside Toasty or into sign-in loops', () => {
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
  assert.equal(pageFallback('/club/test-club', { ...member, status: 'pending' }).to, '/')
  for (const path of ['/attendance','/mom','/approvals','/renewals','/photo-upload','/poll-editor','/register-excom','/manage-pathways']) {
    assert.equal(pageFallback(path, member).to, '/excom-dashboard')
  }
})
