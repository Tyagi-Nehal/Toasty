import { createClient } from '@supabase/supabase-js'
import { createSessionFetch } from './sessionFetch.js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { global: { fetch: createSessionFetch() } },
)
