import { supabase } from './supabaseClient.js'
import { clearAccount } from './mockAuth.js'
export async function signOutAccount() {
  const {error}=await supabase.auth.signOut()
  if(error)throw error
  clearAccount()
}
