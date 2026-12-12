import test from 'node:test'
import assert from 'node:assert/strict'
import { getDefaultMeetingRoleIds, DEFAULT_ROLE_IDS, isSpeakerCount } from '../src/data/roleCatalog.js'

test('every permitted speaker count opens exactly its paired evaluators and preserves the other standard roles', () => {
  const fixed = ['saa','po','tmod','ge','ttm','timer','ah-counter','grammarian','listener']
  for (let count = 1; count <= 12; count++) {
    const ids = getDefaultMeetingRoleIds(count)
    assert.equal(ids.length, 9 + 2 * count)
    assert.deepEqual(ids.filter((id) => !/^(speaker|evaluator)-/.test(id)), fixed)
    assert.deepEqual(ids.filter((id) => /^(speaker|evaluator)-/.test(id)),
      Array.from({length: count}, (_, i) => [`speaker-${i+1}`,`evaluator-${i+1}`]).flat())
  }
  assert.deepEqual(getDefaultMeetingRoleIds(), DEFAULT_ROLE_IDS)
  assert.equal(DEFAULT_ROLE_IDS.length,15)
})

test('invalid speaker counts cannot create an incomplete role board', () => {
  for (const count of [0,-1,1.5,NaN,Infinity,'2',null,2147483648]) {
    assert.equal(isSpeakerCount(count),false)
    assert.throws(() => getDefaultMeetingRoleIds(count),/positive whole number/)
  }
})
