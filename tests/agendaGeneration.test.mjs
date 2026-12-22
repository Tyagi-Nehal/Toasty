import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

// Execute the actual agenda generator with isolated persistence and role data.
// No Supabase requests or real club records are involved.
const originalStorage = globalThis.localStorage
const memory = new Map()
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
globalThis.__toastyAgendaFixture = { regularMeetingTime: '17:00', venue: 'Club room' }
const modules = {
  './meetingGuests.js': `export async function getMeetingGuestRoleNames(){return globalThis.__toastyAgendaFixture.guestRoleNames??[]}`,
  './supabaseClient.js': `const saved = new Map()
    export const supabase = {
      from: () => ({ select: () => ({ eq: (_field, id) => ({ maybeSingle: async () => ({ data: saved.get(id) }) }) }) }),
      rpc: async (_name, { p_row }) => {
        const row = {...p_row, updated_at: new Date().toISOString()}
        saved.set(row.meeting_id, row)
        return {data: [row], error: null}
      },
    }`,
  './mockRolesStore.js': `export async function getMeeting(id) { return {id, dateLabel:'Thursday, 17 Dec', roles:globalThis.__toastyAgendaFixture.roles ?? {saa:{takenBy:'SAA'}, po:{takenBy:'President'}, tmod:{takenBy:'TMOD'}}} }`,
  './mockNotificationsStore.js': `export function pushNotification() {}`,
  './mockAuth.js': `export function getAccount() {return {clubId:'fixture'}}; export function hasExcomRole(){return true}`,
  './clubConfigurations.js': `export async function getClubConfigurations() {return globalThis.__toastyAgendaFixture}`,
}
const server = await createServer({
  configFile: false, cacheDir: 'node_modules/.cache/agenda-generation-tests', server: { middlewareMode: true, hmr: false, ws: false },
  plugins: [{
    name: 'isolated-agenda-fixtures',
    enforce: 'pre',
    resolveId(source) {
      const key = Object.keys(modules).find((candidate) => source === candidate || source.endsWith(`/src/lib/${candidate.slice(2)}`))
      if (key) return `\0agenda-fixture:${key}`
    },
    load(id) { if (id.startsWith('\0agenda-fixture:')) return modules[id.slice('\0agenda-fixture:'.length)] },
  }],
})
after(async () => {
  await server.close()
  if (originalStorage === undefined) delete globalThis.localStorage
  else globalThis.localStorage = originalStorage
  delete globalThis.__toastyAgendaFixture
})
const { generateAgenda, getAgenda, openAgendaDraft, persistAgenda, syncAgendaWithRoleBoard } = await server.ssrLoadModule('/src/lib/mockAgendaStore.js')

test('5 PM club meetings generate networking 4:45–5:00 PM and then the SAA segment', async () => {
  const agenda = await generateAgenda(101, null)
  assert.equal(agenda.overallStartTime, '04:45 PM')
  assert.equal(agenda.items[0].segment, 'Networking')
  assert.equal(agenda.items[0].startTime, '04:45 PM')
  assert.equal(agenda.items[0].endTime, '05:00 PM')
  assert.equal(agenda.items[1].startTime, '05:00 PM')
  assert.equal(agenda.venue, 'Club room')
  assert.equal(agenda.items[1].name, 'TM SAA')
  assert.deepEqual(agenda.items[1].roleIds, ['saa'])
  const officerRows = agenda.items.filter((item) => item.rolePlayer === 'PO')
  assert.equal(officerRows.length, 2)
  assert.ok(officerRows.every((item) => item.name === 'TM President' && item.roleIds[0] === 'po'))
})

test('morning schedules work and an existing VPE start-time override is preserved', async () => {
  globalThis.__toastyAgendaFixture.regularMeetingTime = '09:00'
  assert.equal((await generateAgenda(102, null)).overallStartTime, '08:45 AM')
  const overridden = await generateAgenda(103, { overallStartTime: '06:10 PM', theme: 'Custom theme' })
  assert.equal(overridden.overallStartTime, '06:10 PM')
  assert.equal(overridden.items[0].startTime, '06:10 PM')
  assert.equal(overridden.theme, 'Custom theme')
})

test('club durations drive every generated segment and networking still ends at the regular meeting start', async () => {
  const { DEFAULT_AGENDA_DURATIONS } = await import('../src/lib/agendaDefaults.js')
  globalThis.__toastyAgendaFixture.regularMeetingTime = '17:00'
  globalThis.__toastyAgendaFixture.agendaDurations = { ...DEFAULT_AGENDA_DURATIONS, openingNetworking: 20, saaAddress: 7, presidingAddress: 6, tmodOpening: 9, presidingClosing: 12, closingNetworking: 3 }
  const agenda = await generateAgenda(104, null)
  assert.equal(agenda.overallStartTime, '04:40 PM')
  assert.equal(agenda.items[0].endTime, '05:00 PM')
  assert.equal(agenda.items[1].endTime, '05:07 PM')
  assert.equal(agenda.items[2].endTime, '05:13 PM')
  assert.equal(agenda.items[3].endTime, '05:22 PM')
  assert.equal(agenda.overallEndTime, '05:42 PM')
  const overridden = await generateAgenda(105, {overallStartTime:'06:00 PM'})
  assert.equal(overridden.items[0].startTime, '06:00 PM')
  assert.equal(overridden.items[0].endTime, '06:20 PM')
})

test('Guest and DTM names survive agenda generation and synchronize existing member agendas',async()=>{
 globalThis.__toastyAgendaFixture.guestRoleNames=[{role_id:'saa',designation:'Guest',name:'Faizaan Temporary'},{role_id:'po',designation:'DTM',name:'Aurobindo'}]
 const agenda=await generateAgenda(106,null)
 assert.equal(agenda.items.find((item)=>item.rolePlayer==='SAA').name,'Guest Faizaan Temporary')
 assert.equal(agenda.items.find((item)=>item.rolePlayer==='PO').name,'DTM Aurobindo')
 const stale={...agenda,items:agenda.items.map((item)=>item.rolePlayer==='SAA'?{...item,name:'TM Faizaan T.'}:item)}
 const synced=await syncAgendaWithRoleBoard(106,stale,{readOnly:true})
 assert.equal(synced.items.find((item)=>item.rolePlayer==='SAA').name,'Guest Faizaan Temporary')
 delete globalThis.__toastyAgendaFixture.guestRoleNames
})

test('TBD assignments generate and synchronize as bare TBD without TM/DTM/Guest',async()=>{
 globalThis.__toastyAgendaFixture.roles={saa:{takenBy:'TBD'},po:{takenBy:'TBD'},tmod:{takenBy:'TBD'}}
 const agenda=await generateAgenda(107,null)
 assert.ok(agenda.items.filter((item)=>item.roleIds?.length).every((item)=>item.name==='TBD'))
 const synced=await syncAgendaWithRoleBoard(107,{...agenda,items:agenda.items.map((item)=>({...item,name:item.roleIds.length?'TM TBD':item.name}))},{readOnly:true})
 assert.ok(synced.items.filter((item)=>item.roleIds?.length).every((item)=>item.name==='TBD'))
 delete globalThis.__toastyAgendaFixture.roles
})

test('opening an upcoming meeting prepares its agenda once and skips cancelled meetings', async () => {
  const meeting = { id: 501, hoursUntilMeeting: 4, roles: globalThis.__toastyAgendaFixture.roles ?? {} }
  const first = openAgendaDraft(meeting)
  assert.equal(first, openAgendaDraft(meeting))
  const generated = await first
  assert.ok(generated.items.length > 0)
  const reopened = await openAgendaDraft(meeting)
  assert.equal(reopened.items[0].id, generated.items[0].id)
  assert.equal(await openAgendaDraft({ ...meeting, id: 502, cancelled: true }), null)
})

test('reopening an older agenda drops the removed pair and updates the surviving names and numbers', async () => {
  const roles = {
    tmod: { takenBy: 'Meeting Host' },
    'speaker-1': { takenBy: 'Removed Speaker' },
    'evaluator-1': { takenBy: 'Removed Evaluator' },
    'speaker-2': { takenBy: 'Original Speaker' },
    'evaluator-2': { takenBy: 'Original Evaluator' },
    'speaker-3': { takenBy: 'Another Speaker' },
    'evaluator-3': { takenBy: 'Another Evaluator' },
  }
  globalThis.__toastyAgendaFixture.roles = roles
  try {
    const agenda = await generateAgenda(108, null)
    const legacy = {
      ...agenda,
      items: agenda.items.map(({ speakerRoleId: _speakerRoleId, ...item }) =>
        item.roleIds.includes('speaker-3')
          ? { ...item, roleIds: [], manualNameOverride: true, name: 'Manual speaker name' }
          : item),
    }
    const remaining = { ...roles }
    delete remaining['speaker-1']
    delete remaining['evaluator-1']
    remaining['speaker-2'] = { takenBy: 'Current Speaker' }
    remaining['evaluator-2'] = { takenBy: 'Current Evaluator' }

    await persistAgenda(108, legacy)
    const meeting = { id: 108, roles: remaining }
    const synced = await openAgendaDraft(meeting)
    assert.deepEqual(synced.items.filter((item) => item.rolePlayer === 'Speaker').map((item) => item.name),
      ['TM Current S.', 'Manual speaker name'])
    assert.deepEqual(synced.items.filter((item) => item.rolePlayer === 'Evaluator').map((item) => item.name),
      ['TM Current E.', 'TM Another E.'])
    assert.deepEqual(synced.items.filter((item) => item.segment.includes('Evaluator ') && !item.segment.includes('General')).map((item) => item.segment),
      ['Toastmaster of the Day + Evaluator 1 Introduction', 'Toastmaster of the Day + Evaluator 2 Introduction'])
    assert.equal(synced.items.length, agenda.items.length - 4)
    const originalSpeakerTwo = agenda.items.find((item) => item.roleIds.includes('speaker-2'))
    const newSpeakerOne = synced.items.find((item) => item.roleIds.includes('speaker-2'))
    assert.equal(newSpeakerOne.id, originalSpeakerTwo.id)
    assert.equal(newSpeakerOne.startTime, originalSpeakerTwo.startTime)
    assert.deepEqual((await getAgenda(108)).items, synced.items)
    assert.equal(await syncAgendaWithRoleBoard(108, synced, { meeting, readOnly: true }), synced)
  } finally {
    delete globalThis.__toastyAgendaFixture.roles
  }
})

test('editing a generated agenda follows role additions and removals without replacing unrelated agenda rows', async () => {
  const originalRoles = {
    tmod: { takenBy: 'Meeting Host' },
    ge: { takenBy: 'Old GE' },
    timer: { takenBy: 'Old Timer' },
    grammarian: { takenBy: 'Original Grammarian' },
    ttm: { takenBy: 'Old TTM' },
  }
  globalThis.__toastyAgendaFixture.roles = originalRoles
  try {
    const initial = await generateAgenda(109, null)
    const manual = { id: 'manual', segment: 'Club announcements', name: 'Club President', roleIds: [] }
    const items = initial.items.flatMap((row) => {
      if (row.roleIds.includes('ge') && row.roleIds.includes('timer')) {
        return [{ ...row, name: 'TM Old G.\nTM Old T.\nGuest Grammarian', manualNameOverride: true }]
      }
      if (row.roleIds.includes('ttm')) return [{ ...row, name: 'Guest TTM', manualNameOverride: true }, manual]
      return [row]
    })
    await persistAgenda(109, { ...initial, items })
    const roles = {
      tmod: originalRoles.tmod,
      grammarian: originalRoles.grammarian,
      listener: { takenBy: 'New Listener' },
      'speaker-4': { takenBy: 'New Speaker' },
      'evaluator-4': { takenBy: 'New Evaluator' },
      'Club Quiz Host': { takenBy: 'New Host' },
    }
    const meeting = { id: 109, roles }
    const synced = await openAgendaDraft(meeting)
    const tagl = synced.items.find((row) => row.tagl)
    assert.deepEqual(tagl.roleIds, ['grammarian', 'listener'])
    assert.equal(tagl.segment, 'Grammarian\nListener')
    assert.equal(tagl.rolePlayer, 'GRAMMARIAN\nLISTENER')
    assert.equal(tagl.name, 'Guest Grammarian\nTM New L.')
    assert.ok(synced.items.some((row) => row.segment === 'Toastmaster of the Day Address'))
    assert.ok(!synced.items.some((row) => row.roleIds.some((id) => ['ge', 'timer', 'ttm'].includes(id))))
    assert.ok(!synced.items.some((row) => /General Evaluator|GE Introduction|Table Topic/.test(row.segment)))
    assert.deepEqual(synced.items.filter((row) => row.speakerRoleId === 'speaker-4').map((row) => row.segment), [
      'Toastmaster of the Day + Evaluator 1 Introduction', 'Speech Guidelines',
      'Toastmaster of the Day + Speaker Introduction', 'Speech Delivery',
    ])
    assert.equal(synced.items.find((row) => row.roleIds.includes('speaker-4')).name, 'TM New S.')
    assert.equal(synced.items.find((row) => row.roleIds.includes('evaluator-4')).name, 'TM New E.')
    assert.equal(synced.items.find((row) => row.roleIds.includes('Club Quiz Host')).name, 'TM New H.')
    assert.deepEqual(synced.items.find((row) => row.id === manual.id), manual)
    assert.deepEqual((await openAgendaDraft(meeting)).items, synced.items)
  } finally {
    delete globalThis.__toastyAgendaFixture.roles
  }
})
