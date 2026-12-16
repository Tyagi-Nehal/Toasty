import LoadingSkeleton from '../components/LoadingSkeleton.jsx'
import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext.jsx'
import MemberProfilePage from './MemberProfilePage.jsx'
import PublicNavbar from '../components/PublicNavbar.jsx'
import MemberLayout from '../components/MemberLayout.jsx'
import ProfileIntroduction from '../components/ProfileIntroduction.jsx'
export default function ProfilePage(){
 const {account,loading}=useAuth(),location=useLocation()
 useEffect(()=>{if(!loading && location.hash==='#introduction')requestAnimationFrame(()=>document.getElementById('introduction')?.scrollIntoView({block:'start'}))},[loading,location.hash])
 if(loading)return <>{account?.status === 'guest' && <PublicNavbar />}<LoadingSkeleton width="max-w-4xl" layout="form" label="Loading profile" /></>
 if(!account || !['approved','guest'].includes(account.status))return <Navigate to="/login" replace/>
 if(account.status==='approved')return <MemberProfilePage/>
 return <MemberLayout guestMeeting="profile"><div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10"><h1 className="text-2xl font-extrabold text-ink">{account.name} · My Profile</h1><p className="mt-2 text-sm text-ink/60">{account.email}</p><ProfileIntroduction/></div></MemberLayout>
}
