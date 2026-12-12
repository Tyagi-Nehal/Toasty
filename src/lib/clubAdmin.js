import { supabase } from './supabaseClient.js'

// The server resolves access from the signed-in Auth UID and trusted app_metadata.
// Never infer administrator privileges from an email constant or user_metadata.
export async function hasClubAdminAccess(clubId) {
  if (!clubId) return false
  const { data, error } = await supabase.rpc('get_my_test_admin_clubs')
  if (error) return false
  return (data ?? []).some((club) => club.club_id === clubId)
}
