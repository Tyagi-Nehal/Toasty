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
 'mockAuth.js':`export function getDisplayRole(){return 'VPE'} export function clearAccount(){globalThis.__publicSession.cleared++;globalThis.__publicSession.account=null}`,
}
const server=await createServer({configFile:false,cacheDir:'node_modules/.cache/public-session-tests',server:{middlewareMode:true,hmr:false,ws:false},plugins:[{
 name:'public-session-fixtures',enforce:'pre',resolveId(source){const name=source.split('/').at(-1);if(fixtures[name])return '\0public-session:'+name},load(id){if(id.startsWith('\0public-session:'))return fixtures[id.slice('\0public-session:'.length)]},
}]})
after(async()=>{await server.close();delete globalThis.__publicSession})
const {default:PublicNavbar}=await server.ssrLoadModule('/src/components/PublicNavbar.jsx')
const {signOutAccount}=await server.ssrLoadModule('/src/lib/sessionActions.js')
const render=(props={})=>renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/club/test-club']},createElement(PublicNavbar,{showClubLinks:true,...props})))

test('public navigation puts account actions in one menu and keeps club sections separate', () => {
 for (const status of ['approved', 'guest']) {
  globalThis.__publicSession.account = { status, email: 'session@example.invalid' }
  const html = render({ showMemberPageLinks: true })
  const menuId = html.match(/aria-label="Account menu" aria-controls="([^"]+)"/)[1]
  const menu = html.slice(html.indexOf(`id="${menuId}"`), html.indexOf('aria-label="Club navigation"'))
  assert.match(menu, /My invitations.*My dashboard.*My profile.*Log out/)
  assert.equal(menu.includes('href="/feedback"'), status === 'approved')
  assert.doesNotMatch(html, /href="\/login"/)
  const clubNav = html.split('aria-label="Club navigation"')[1]
  assert.match(clubNav, /Our Story.*Achievements.*Meet Our Mentors.*Meet Our ExCom/)
  assert.match(clubNav, /href="\/club\/test-club#mentors".*href="\/club\/test-club#excom"/)
  assert.match(clubNav, /w-full.*min-w-max flex-1 justify-center/)
  assert.doesNotMatch(clubNav, /My invitations|My dashboard|Log out|Past ExCom/)
 }
 globalThis.__publicSession.account = null
 assert.match(render(), /href="\/login"/)
 assert.doesNotMatch(render(), /Log out/)
})
test('successful sign-out clears the cached account; failed sign-out preserves it and reports the error',async()=>{
 globalThis.__publicSession.account={status:'guest'}
 await signOutAccount()
 assert.equal(globalThis.__publicSession.account,null);assert.equal(globalThis.__publicSession.cleared,1)
 globalThis.__publicSession.account={status:'approved'};globalThis.__publicSession.error=new Error('Network unavailable')
 await assert.rejects(signOutAccount(),/Network unavailable/)
 assert.equal(globalThis.__publicSession.cleared,1);assert.equal(globalThis.__publicSession.account.status,'approved')
})
