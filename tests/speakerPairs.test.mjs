import test from 'node:test'
import assert from 'node:assert/strict'
import { getRoleDefinition, meetingRoleDefinitions } from '../src/data/roleCatalog.js'
import { pairRoleIds, pairAssignmentSnapshot, evaluatorManagedWithSpeaker } from '../src/lib/speakerPairs.js'

test('speaker and evaluator numbers continue beyond the old catalog and stay interleaved numerically', () => {
  const roles=meetingRoleDefinitions(['timer','evaluator-10','speaker-10','speaker-2','evaluator-2','speaker-9','evaluator-9','tmod','Custom activity'])
  assert.deepEqual(roles.map((role)=>role.id),['tmod','speaker-2','evaluator-2','speaker-9','evaluator-9','speaker-10','evaluator-10','timer','Custom activity'])
  assert.deepEqual(roles.filter((role)=>/^(speaker|evaluator)-/.test(role.id)).map((role)=>role.name), [
    'Prepared Speaker 1', 'Individual Evaluator 1', 'Prepared Speaker 2',
    'Individual Evaluator 2', 'Prepared Speaker 3', 'Individual Evaluator 3',
  ])
  assert.equal(getRoleDefinition('speaker-10').name,'Prepared Speaker 10')
  assert.equal(getRoleDefinition('evaluator-10').description,"Evaluates Prepared Speaker 10's speech.")
  assert.equal(getRoleDefinition('Custom activity'),null)
  assert.deepEqual(pairRoleIds('speaker-9'),['speaker-9','evaluator-9'])
})

test('removal review includes the evaluator even when the speaker is unassigned', () => {
  const roles={ 'speaker-2':{status:'open'},'evaluator-2':{status:'taken',takenBy:'Evaluator',takenByEmail:'evaluator@example.test'},timer:{status:'auto',takenBy:'Timer'} }
  assert.deepEqual(pairAssignmentSnapshot(roles,'speaker-2'),{
    'speaker-2':{status:'open',name:null,email:null},'evaluator-2':{status:'taken',name:'Evaluator',email:'evaluator@example.test'},
  })
  assert.equal(evaluatorManagedWithSpeaker('evaluator-2',roles),true)
  assert.equal(evaluatorManagedWithSpeaker('evaluator-3',roles),false)
  assert.deepEqual(pairAssignmentSnapshot(roles,'speaker-3'),{})
})
