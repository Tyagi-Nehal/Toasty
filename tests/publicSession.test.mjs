import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'

globalThis.__publicSession={account:null,error:null,cleared:0,calls:0}
const fixtures={
 'AuthContext.jsx':`export function useAuth(){return {account:globalThis.__publicSession.account,loading:false,async signOut(){}}}`,
 'supabaseClient.js':`export const supabase={auth:{async signOut(){globalThis.__publicSession.calls++;return {error:globalThis.__publicSession.error}}}}`,
 'mockAuth.js':`export function clearAccount(){globalThis.__publicSession.cleared++;globalThis.__publicSession.account=null}`,
}
const server=await createServer({configFile:false,cacheDir:'node_modules/.cache/public-session-tests',server:{middlewareMode:true,hmr:false,ws:false},plugins:[{
 name:'public-session-fixtures',enforce:'pre',resolveId(source){const name=source.split('/').at(-1);if(fixtures[name])return '\0public-session:'+name},load(id){if(id.startsWith('\0public-session:'))return fixtures[id.slice('\0public-session:'.length)]},
}]})
after(async()=>{await server.close();delete globalThis.__publicSession})
const {default:PublicNavbar}=await server.ssrLoadModule('/src/components/PublicNavbar.jsx')
const {signOutAccount}=await server.ssrLoadModule('/src/lib/sessionActions.js')
const render=(props={})=>renderToStaticMarkup(createElement(MemoryRouter,null,createElement(PublicNavbar,{showClubLinks:true,...props})))

test('signed-in members and guests have invitations and sign-out on public pages, with no login prompt',()=>{
 for(const status of ['approved','guest']){
  globalThis.__publicSession.account={status,email:'session@example.invalid'}
  const html=render()
  assert.match(html,/My invitations/);assert.match(html,/Sign out/);assert.doesNotMatch(html,/href="\/login"/)
  if(status==='approved')assert.match(html,/My dashboard/)
  const clubNav=render({hideSignOut:true,showMemberPageLinks:true})
  assert.doesNotMatch(clubNav,/Sign out/)
  assert.match(clubNav,/My invitations/)
  if(status==='approved')assert.match(clubNav,/My dashboard/)
 }
 globalThis.__publicSession.account=null
 assert.match(render(),/href="\/login"/);assert.doesNotMatch(render(),/Sign out/)
})
test('successful sign-out clears the cached account; failed sign-out preserves it and reports the error',async()=>{
 globalThis.__publicSession.account={status:'guest'}
 await signOutAccount()
 assert.equal(globalThis.__publicSession.account,null);assert.equal(globalThis.__publicSession.cleared,1)
 globalThis.__publicSession.account={status:'approved'};globalThis.__publicSession.error=new Error('Network unavailable')
 await assert.rejects(signOutAccount(),/Network unavailable/)
 assert.equal(globalThis.__publicSession.cleared,1);assert.equal(globalThis.__publicSession.account.status,'approved')
})
