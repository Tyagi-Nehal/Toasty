import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'

// Render every real route for every role without running effects, signing in,
// sending Supabase requests, or changing any live account or club records.
const originalStorage = globalThis.localStorage
const memory = new Map()
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key),
}
const fixtures = {
  'AuthContext.jsx': `export function useAuth(){return {account:globalThis.__navigationAccount,loading:!!globalThis.__navigationLoading}}`,
  'supabaseClient.js': `export const supabase = new Proxy({}, {get(){throw new Error('Navigation rendering must not call Supabase')}})`,
  'mockFounderAuth.js': `export function isFounderEmail(){return globalThis.__navigationRole==='Founder'}`,
}
const server = await createServer({
  configFile: false, cacheDir: 'node_modules/.cache/navigation-tests',
  server: { middlewareMode: true, hmr: false, ws: false },
  plugins: [{
    name: 'offline-navigation-fixtures', enforce: 'pre',
    resolveId(source) {
      const name = source.split('/').at(-1)
      if (fixtures[name]) return `\0navigation:${name}`
    },
    load(id) { if (id.startsWith('\0navigation:')) return fixtures[id.slice('\0navigation:'.length)] },
  }],
})
after(async () => {
  await server.close()
  if (originalStorage === undefined) delete globalThis.localStorage
  else globalThis.localStorage = originalStorage
  delete globalThis.__navigationAccount
  delete globalThis.__navigationRole
  delete globalThis.__navigationLoading
})
const { default: App } = await server.ssrLoadModule('/src/App.jsx')
const source = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8')
const paths = [...source.matchAll(/<Route\s+path="([^"]+)"/g)].map((match) => match[1]
  .replace(':view','roles').replace(':meetingId', '123').replace(':clubId', 'test-club').replace(':token', '00000000-0000-4000-8000-000000000001').replace('*', '/unknown-page'))
const roles = ['Visitor','Pending member','Member','President','VPE','Ass. VPE','VPM','Ass. VPM',
  'VPPR','Ass. VPPR','Secretary','Ass. Secretary','Treasurer','Ass. Treasurer','SAA','TMOD','Grammarian','Founder','Admin','Invited guest']

for (const role of roles) {
  test(`Every page has an escape route for ${role}`, () => {
    globalThis.__navigationRole = role
    const account = role === 'Visitor' ? null : {
      name: 'Navigation Test', email: 'navigation@example.test', clubId: 'test-club',
      status: role === 'Pending member' ? 'pending' : role === 'Invited guest' ? 'guest' : 'approved',
      isClubAdmin: role === 'Admin',
      excomRoles: ['Member','Pending member','TMOD','Grammarian','Founder','Admin','Invited guest'].includes(role) ? [] : [role],
    }
    globalThis.__navigationAccount = account
    if (account) memory.set('toasty_mock_account', JSON.stringify(account))
    else memory.delete('toasty_mock_account')
    assert.ok(paths.length >= 35, 'Audit must include the complete route inventory')
    for (const path of paths) {
      const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(App)))
      if (path === '/') continue
      assert.match(html, /aria-label="Back navigation"/, `${role}: ${path}`)
      if (account) {
        assert.equal((html.match(/aria-label="Back navigation"/g) ?? []).length, 1, `${role}: ${path}`)
        assert.match(html, /<header[^>]*>(?:(?!<\/header>).)*aria-label="Back navigation"/s, `${role}: ${path}`)
      }
      assert.match(html, />Back<\/span>/, `${role}: ${path}`)
    }
  })
}

test('Back navigation remains available while account and protected pages are loading', () => {
  globalThis.__navigationLoading = true
  const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/register-excom'] }, createElement(App)))
  assert.match(html, /aria-label="Back navigation"/)
  assert.match(html, /Loading/)
  globalThis.__navigationLoading = false
})

test('upcoming assignments link to Roles for their own meeting and offer only Back out', async () => {
  const { default: UpcomingMeetingCard } = await server.ssrLoadModule('/src/components/UpcomingMeetingCard.jsx')
  const { InvitationContext } = await server.ssrLoadModule('/src/lib/InvitationContext.jsx')
  const meeting = {
    id: 42, label: 'Meeting 42', dateLabel: 'Thursday',
    roles: { 'speaker-1': { status: 'auto' } }, myRoleIds: ['speaker-1'],
  }
  function renderCard(overrides, invitation = null) {
    const card = createElement(UpcomingMeetingCard, {
      meeting: { ...meeting, ...overrides },
      membership: { isActive: true },
    })
    return renderToStaticMarkup(createElement(MemoryRouter, null,
      createElement(InvitationContext.Provider, { value: invitation }, card)))
  }

  const assigned = renderCard({})
  assert.match(assigned, /href="\/roles\?meeting=42"[^>]*>View my roles/)
  assert.match(assigned, /<button[^>]*bg-red-700[^>]*>.*Back out<\/button>/)
  assert.doesNotMatch(assigned, /\b(?:Accept|Decline)\b|Awaiting your response/)
  assert.match(renderCard({ finalized: true }), /<button[^>]*disabled=""[^>]*>.*Back out<\/button>/)
  assert.match(renderCard({ myRoleIds: [] }), /href="\/roles\?meeting=42"[^>]*>Book a slot/)

  const invited = renderCard({}, { path: (id, tab) => `/invitations/${id}/${tab}` })
  assert.match(invited, /href="\/invitations\/42\/roles"[^>]*>View my roles/)
  assert.doesNotMatch(invited, /Back out/)
})

test('member navbar keeps one parent tab active on officer, profile, and meeting pages', async () => {
  const { default: MemberLayout } = await server.ssrLoadModule('/src/components/MemberLayout.jsx')
  const { InvitationContext } = await server.ssrLoadModule('/src/lib/InvitationContext.jsx')
  const account = { name:'Navigation Test', email:'nav@example.test', status:'approved', clubId:'test-club', excomRoles:['VPE'] }
  globalThis.__navigationAccount = account
  memory.set('toasty_mock_account', JSON.stringify(account))

  function activeHref(path, invitation = null) {
    const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries:[path] },
      createElement(InvitationContext.Provider, { value:invitation }, createElement(MemberLayout))))
    const nav = html.match(/<nav aria-label="Member navigation"[^>]*>(.*?)<\/nav>/s)[1]
    const active = [...nav.matchAll(/<a(?=[^>]*aria-current="(?:page|location)")[^>]*href="([^"]+)"/g)]
    assert.equal(active.length, 1)
    return active[0][1]
  }

  for (const path of ['/role-management', '/agenda-editor', '/club-configurations/agenda-defaults', '/photo-upload', '/attendance', '/mom', '/pathway-progress']) {
    assert.equal(activeHref(path), '/excom-dashboard', path)
  }
  for (const tab of ['/dashboard', '/roles', '/agenda', '/minutes', '/attendance-log', '/photos', '/achievements', '/pathways']) {
    assert.equal(activeHref(tab + '?meeting=42'), tab)
    assert.equal(activeHref({ pathname:'/profile', state:{ memberTab:tab } }), tab)
  }
  const path = (id, view) => `/invited-meetings/${id}/${view}`
  assert.equal(activeHref('/invited-meetings/42', { meetingId:42, view:'dashboard', path, meetings:[{ id:42 }] }), path(42,'dashboard'))
  assert.equal(activeHref(path(42,'attendance'), { meetingId:42, view:'attendance', path, meetings:[{ id:42 }] }), path(42,'attendance'))
})

test('speaker-only and evaluator-only assignments render an empty introductions panel', async () => {
  const { default: MeetingRoleBriefing } = await server.ssrLoadModule('/src/components/MeetingRoleBriefing.jsx')
  const render = (myRoleIds, cancelled = false) => renderToStaticMarkup(
    createElement(MeetingRoleBriefing, { meeting: { id: 42, myRoleIds, cancelled, roles: { ge: { status: 'taken' }, timer: { status: 'taken' } } } }),
  )
  assert.match(render(['speaker-1']), /You won’t be introducing anyone at this meeting/)
  assert.doesNotMatch(render(['speaker-1']), /Loading meeting introductions|Speech title/)
  assert.match(render(['speaker-1', 'tmod']), /Loading meeting introductions/)
  assert.match(render(['evaluator-1']), /You won’t be introducing anyone at this meeting/)
  assert.doesNotMatch(render(['evaluator-1']), /Loading meeting introductions|Speech title/)
  assert.match(render(['evaluator-1', 'ge']), /Loading meeting introductions/)
  const { default: MeetingSpeechDetails } = await server.ssrLoadModule('/src/components/MeetingSpeechDetails.jsx')
  const evaluatorCard = renderToStaticMarkup(createElement(MeetingSpeechDetails, {
    roleId: 'evaluator-1', meeting: { id: 42, roles: {} },
  }))
  assert.match(evaluatorCard, /Speech to evaluate/)
  assert.match(evaluatorCard, /Loading the assigned speech/)

  assert.equal(render(['speaker-1'], true), '')
  assert.equal(render([]), '')
})

test('data-loading views reserve the same width and card layout as their pages', () => {
  const account = {
    name: 'Navigation Test', email: 'nav@example.test', status: 'approved',
    clubId: 'test-club', excomRoles: ['VPM'],
  }
  globalThis.__navigationAccount = account
  memory.set('toasty_mock_account', JSON.stringify(account))

  function render(path) {
    return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] }, createElement(App)))
  }

  for (const [path, label, shape] of [
    ['/club/test-club', 'Loading club', /lg:grid-cols-6/],
    ['/excom-dashboard', 'Loading members', /mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3/],
    ['/roles', 'Loading meeting roles', /Select Your Role.*Meeting date.*Loading meeting dates.*My speech details.*Your meeting introductions.*Sergeant at Arms.*Prepared Speaker 1/s],
    ['/agenda', 'Loading agenda', /table-fixed.*Start Time.*End Time.*Segment.*Role Player.*Name.*sm:hidden/s],
    ['/minutes', 'Loading minutes', /Minutes of Meeting.*Meeting date.*Loading meeting dates.*Meeting Details.*Sergeant at Arms.*Presiding Officer.*Toastmaster of the Day/s],
    ['/attendance-log', 'Loading attendance', /max-w-2xl/],
    ['/photos', 'Loading photos', /aspect-video/],
    ['/achievements', 'Loading achievements', /sm:grid-cols-2/],
    ['/pathways', 'Loading Pathways', /max-w-4xl/],
  ]) {
    const html = render(path)
    assert.ok(html.includes(label), path)
    assert.match(html, /skeleton-shimmer/, path)
    assert.match(html, shape, path)
  }
})

test('evaluation form controls start inside the assigned role card with a stable loading state', async () => {
  const { default: EvaluationFormAttachment } = await server.ssrLoadModule('/src/components/EvaluationFormAttachment.jsx')
  const render = (roleId) => renderToStaticMarkup(createElement(EvaluationFormAttachment, { meetingId: 42, roleId }))
  const speaker = render('speaker-2')
  assert.match(speaker, /type="file" accept="application\/pdf,\.pdf"/)
  assert.match(speaker, /Attach PDF/)
  assert.doesNotMatch(speaker, /Download Evaluation Form/)

  const evaluator = render('evaluator-2')
  assert.match(evaluator, /<button[^>]*disabled=""[^>]*aria-describedby="[^"]+"[^>]*>.*Download Evaluation Form/)
  assert.match(evaluator, /Checking for an attached evaluation form/)
  assert.doesNotMatch(evaluator, /type="file"|Attach PDF/)
})
