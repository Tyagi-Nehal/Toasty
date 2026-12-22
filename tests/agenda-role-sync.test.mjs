import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reconcileAgendaRows } from '../src/lib/agendaRoleSync.js'

function sync(items, named, roleIds) {
  const roles = Object.fromEntries(roleIds.map((id) => [id, {}]))
  return reconcileAgendaRows(items, roles, named, [], []).items
}

test('existing officer defaults follow meeting assignments independently of TMOD', () => {
  const rows = [
    { rolePlayer: 'SAA', segment: 'Sergeant At Arms Address', name: 'TM Durva S.', roleIds: [] },
    { rolePlayer: 'PO', segment: 'Presiding Officer Address', name: 'TM Sarvajit S.', roleIds: [] },
    { rolePlayer: 'PO', segment: 'Presiding Officer Address + Poll Session', name: 'TM Sarvajit S.', roleIds: [] },
    { name: 'Old TMOD', roleIds: ['tmod'] },
  ]
  const names = { saa: 'TM Alice A.', po: 'TM Bob B.', tmod: 'TM Carol C.' }
  const synced = sync(rows, (id) => names[id] ?? '', Object.keys(names))
  assert.deepEqual(synced.map((row) => row.name), ['TM Alice A.', 'TM Bob B.', 'TM Bob B.', 'TM Carol C.'])
  assert.deepEqual(synced.map((row) => row.roleIds), [['saa'], ['po'], ['po'], ['tmod']])
  assert.equal(rows[0].name, 'TM Durva S.')
  const reopened = sync(synced, (id) => id === 'saa' ? '' : names[id], Object.keys(names))
  assert.equal(reopened[0].name, '')
  assert.equal(sync(synced, (id) => names[id], Object.keys(names))[0], synced[0])
})

test('manual names and unrelated rows survive synchronization', () => {
  const rows = [
    { rolePlayer: 'PO', segment: 'Presiding Officer Address', name: 'DTM Guest', roleIds: [] },
    { rolePlayer: 'SAA', segment: 'Sergeant At Arms Address', name: 'TM Durva S.', roleIds: [], manualNameOverride: true },
    { rolePlayer: 'PO', segment: 'Custom address', name: 'TM Sarvajit S.', roleIds: [] },
  ]
  const synced = sync(rows, () => 'Replacement', ['saa'])
  assert.deepEqual(synced.map((row) => row.name), rows.map((row) => row.name))
  assert.deepEqual(synced[1].roleIds, ['saa'])
  assert.equal(synced[2], rows[2])
})
