import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const previousLocal=globalThis.localStorage, previousSession=globalThis.sessionStorage
function memoryStorage(){const data=new Map();return {getItem:(key)=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:(key)=>data.delete(key),clear:()=>data.clear()}}
globalThis.localStorage=memoryStorage();globalThis.sessionStorage=memoryStorage()
globalThis.__adminAuthFixture={admin:false,roles:['VPE']}
const fixtures={
  'meetingGuests.js':`export async function getMyMeetingInvitations(){return globalThis.__adminAuthFixture.invitations ?? []}`,
  'supabaseClient.js':`export const supabase={from(){return {select(){return this},eq(){return this},async maybeSingle(){return {data:globalThis.__adminAuthFixture.signup??null}}}}}`,
  'clubAdmin.js':`export async function hasClubAdminAccess(clubId){return clubId==='club-a'&&globalThis.__adminAuthFixture.admin}`,
  'mockExcomRegistry.js':`export const ASSOCIATE_ELIGIBLE_ROLES=['VPE','VPPR','VPM','Secretary','Treasurer']; export async function getRolesForEmail(){return {roles:globalThis.__adminAuthFixture.roles,clubId:'club-a'}}; export async function getNamesByRoleForEmail(){return {VPE:'Faizaan'}}`,
  'mockClubRegistry.js':`export async function verifyPresident(){return {verified:false,clubs:[]}};export async function setActiveClub(){}`,
  'mockMemberSignups.js':`export async function getOrCreateSignupStatus(){return {name:'Member',status:'approved',clubId:'club-a'}}`,
  'mockExcomApplications.js':`export async function submitExcomApplication(){}`,
}
const server=await createServer({configFile:false,cacheDir:'node_modules/.cache/admin-auth-tests',server:{middlewareMode:true,hmr:false,ws:false},plugins:[{
  name:'isolated-admin-auth',enforce:'pre',resolveId(source){const name=source.split('/').at(-1);if(fixtures[name])return '\0admin-auth:'+name},
  load(id){if(id.startsWith('\0admin-auth:'))return fixtures[id.slice('\0admin-auth:'.length)]},
}]})
after(async()=>{await server.close();if(previousLocal===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousLocal;if(previousSession===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=previousSession;delete globalThis.__adminAuthFixture})
const auth=await server.ssrLoadModule('/src/lib/mockAuth.js')

test('trusted club admin sign-in exposes all officer tools while preserving the real appointments and display name',async()=>{
  globalThis.__adminAuthFixture={admin:true,roles:['VPE']}
  const account=await auth.syncAccountFromSupabaseUser({email:'faizaannasir06@gmail.com',user_metadata:{full_name:'Faizaan'}})
  assert.equal(account.isClubAdmin,true);assert.deepEqual(account.excomRoles,['Admin','VPE']);assert.equal(account.name,'Faizaan')
  auth.setActiveRoleOverride('VPE')
  assert.equal(auth.getDisplayRole(account),'Admin')
  for(const role of ['President','VPE','VPM','VPPR','Secretary','Treasurer','SAA'])assert.equal(auth.hasExcomRole(role),true)
})

test('ordinary officers and forged user metadata do not receive admin access',async()=>{
  globalThis.__adminAuthFixture={admin:false,roles:['VPE']}
  const account=await auth.syncAccountFromSupabaseUser({email:'member@example.invalid',user_metadata:{admin:true,isClubAdmin:true}})
  assert.equal(account.isClubAdmin,false);assert.deepEqual(account.excomRoles,['VPE'])
  assert.equal(auth.hasExcomRole('VPE'),true);assert.equal(auth.hasExcomRole('President'),false);assert.equal(auth.hasExcomRole('SAA'),false)
})

test('an invitation creates guest-only navigation without manufacturing club membership or officer roles',async()=>{
  globalThis.__adminAuthFixture={admin:false,roles:[],invitations:[{meeting_id:1,club_id:'invited-club',guest_name:'Invited Person'}]}
  const account=await auth.syncAccountFromSupabaseUser({email:'guest@example.invalid'})
  assert.equal(account.status,'guest'); assert.equal(account.clubId,null); assert.deepEqual(account.excomRoles,[])
  assert.equal(auth.hasExcomRole('VPE'),false)
  globalThis.__adminAuthFixture.signup={name:'Existing Member',status:'approved',club_id:'home-club'}
  const member=await auth.syncAccountFromSupabaseUser({email:'member@example.invalid'})
  assert.equal(member.status,'approved'); assert.equal(member.clubId,'home-club'); assert.equal(member.invitations.length,1)
})
