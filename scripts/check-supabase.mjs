import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'

const root = new URL('../', import.meta.url)
const localEnv = new URL('.env.local', root)
const env = {
  ...(existsSync(localEnv) ? parseEnv(readFileSync(localEnv, 'utf8')) : {}),
  ...process.env,
}
const snapshot = JSON.parse(readFileSync(new URL('supabase/architecture.snapshot.json', root), 'utf8'))

async function main() {
  const url = env.VITE_SUPABASE_URL?.replace(/\/$/, '')
  const key = env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.')
  if (new URL(url).origin !== `https://${snapshot.project_ref}.supabase.co`) {
    throw new Error('The configured URL does not match the Toasty project in the architecture snapshot.')
  }
  if (key.startsWith('sb_secret_')) throw new Error('A server secret cannot be used as a frontend key.')
  if (key.split('.').length === 3) {
    const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString())
    if (payload.role !== 'anon') throw new Error('The frontend JWT key must have the anon role.')
  } else if (!key.startsWith('sb_publishable_')) {
    throw new Error('Expected a publishable key or legacy anonymous JWT key.')
  }
  const headers = { apikey: key }
  if (!key.startsWith('sb_publishable_')) headers.Authorization = `Bearer ${key}`
  async function request(path) {
    return fetch(`${url}${path}`, { headers, signal: AbortSignal.timeout(20_000) })
  }
  const auth = await request('/auth/v1/settings')
  if (!auth.ok) throw new Error(`Auth connection failed (HTTP ${auth.status}).`)
  if (!(await auth.json()).external?.google) throw new Error('Google sign-in is disabled.')
  console.log('PASS: project connection and Google sign-in configuration')
  for (const [table, columns] of [
    ['clubs', 'id'], ['president_verifications', 'name,email,status'],
    ['club_mentors', 'id'], ['club_content_blocks', 'id'],
    ['club_page_photos', 'id'], ['excom_profiles', 'id'],
  ]) {
    const response = await request(`/rest/v1/${table}?select=${columns}&limit=0`)
    if (!response.ok) throw new Error(`Public API check failed for ${table} (HTTP ${response.status}).`)
  }
  console.log('PASS: six public table endpoints (no records downloaded)')
  for (const table of ['members', 'feedback', 'member_signups', 'member_renewals', 'poll_votes']) {
    const response = await request(`/rest/v1/${table}?select=id&limit=1`)
    const body = await response.json()
    const denied = [401, 403].includes(response.status) && body.code === '42501'
    const empty = response.ok && Array.isArray(body) && body.length === 0
    if (!denied && !empty) throw new Error(`Anonymous access check failed for ${table}.`)
  }
  console.log('PASS: anonymous requests cannot read five private table samples')
  console.log('These checks do not replace signed-in role tests or a complete security review.')
}

main().catch((error) => {
  console.error(`Supabase check failed: ${error.message}`)
  process.exitCode = 1
})
