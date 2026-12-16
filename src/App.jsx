import { Fragment } from 'react'
import CompleteProfilePrompt from './components/CompleteProfilePrompt.jsx'
import InvitationsPage from './pages/InvitationsPage.jsx'
import InvitedMeetingPage from './pages/InvitedMeetingPage.jsx'
import PathwayProgressPage from './pages/PathwayProgressPage.jsx'
import { Routes, Route, useLocation } from 'react-router-dom'
import LandingPage from './pages/LandingPage.jsx'
import ClubHomePage from './pages/ClubHomePage.jsx'
import SignUpPage from './pages/SignUpPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import MemberDashboard from './pages/MemberDashboard.jsx'
import RoleSelectionPage from './pages/RoleSelectionPage.jsx'
import AgendaPage from './pages/AgendaPage.jsx'
import VotingPollPage from './pages/VotingPollPage.jsx'
import AttendancePage from './pages/AttendancePage.jsx'
import MOMPage from './pages/MOMPage.jsx'
import MinutesPage from './pages/MinutesPage.jsx'
import AttendanceLogPage from './pages/AttendanceLogPage.jsx'
import PhotoMemoriesPage from './pages/PhotoMemoriesPage.jsx'
import PastExcomPage from './pages/PastExcomPage.jsx'
import ExcomPage from './pages/ExcomPage.jsx'
import MentorPage from './pages/MentorPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import AchievementsPage from './pages/AchievementsPage.jsx'
import FeedbackPage from './pages/FeedbackPage.jsx'
import FeedbackInboxPage from './pages/FeedbackInboxPage.jsx'
import ExComDashboard from './pages/ExComDashboard.jsx'
import RoleManagementPage from './pages/RoleManagementPage.jsx'
import AgendaEditorPage from './pages/AgendaEditorPage.jsx'
import AgendaDefaultsPage from './pages/AgendaDefaultsPage.jsx'
import ClubConfigurationsPage from './pages/ClubConfigurationsPage.jsx'
import PollEditorPage from './pages/PollEditorPage.jsx'
import NewMemberApprovalsPage from './pages/NewMemberApprovalsPage.jsx'
import RenewalManagementPage from './pages/RenewalManagementPage.jsx'
import PhotoUploadPage from './pages/PhotoUploadPage.jsx'
import AssignMentorsPage from './pages/AssignMentorsPage.jsx'
import ManageMentorsPage from './pages/ManageMentorsPage.jsx'
import RegisterClubPage from './pages/RegisterClubPage.jsx'
import RegisterPresidentPage from './pages/RegisterPresidentPage.jsx'
import RegisterExcomPage from './pages/RegisterExcomPage.jsx'
import FounderLoginPage from './pages/FounderLoginPage.jsx'
import ClubReviewPage from './pages/ClubReviewPage.jsx'
import RequireApprovedAccount from './components/RequireApprovedAccount.jsx'
import RequireExcomRole from './components/RequireExcomRole.jsx'
import ComingSoon from './pages/ComingSoon.jsx'
import ExcomDeductionsPage from './pages/ExcomDeductionsPage.jsx'
import PublicPollPage from './pages/PublicPollPage.jsx'
import PathwaysPage from './pages/PathwaysPage.jsx'
import NavigationScroll from './components/NavigationScroll.jsx'
import PageBackNavigation, { PageHistoryProvider } from './components/PageBackNavigation.jsx'
import PublicNavbar from './components/PublicNavbar.jsx'

import { MemberShell } from './components/MemberLayout.jsx'
import { useAuth } from './lib/AuthContext.jsx'
import { officerPages } from './lib/pageNavigation.js'

const memberPaths = new Set([
  '/dashboard', '/roles', '/agenda', '/poll', '/minutes', '/attendance-log',
  '/photos', '/achievements', '/pathways', '/feedback', '/excom-dashboard', '/profile',
  ...officerPages,
])

const routesWithPublicHeader = new Set([
  '/', '/club', '/mentors', '/excom', '/past-excom', '/register-club',
  '/register-president', '/invitations', '/invited-meetings',
])

function App() {
  const { pathname } = useLocation()
  const { account, loading } = useAuth()
  const routeSection = '/' + pathname.split('/')[1]
  const memberPage = memberPaths.has(routeSection) && (account?.status === 'approved' || (loading && routeSection !== '/profile'))
  const Layout = memberPage ? MemberShell : Fragment
  const signedIn = Boolean(account)
  const hasOwnHeader = memberPage || routesWithPublicHeader.has(routeSection)
    || (routeSection === '/profile' && account?.status === 'guest')
  return (
    <PageHistoryProvider>
      <div style={{ '--back-navigation-height': signedIn || pathname === '/' ? '0px' : '61px' }}>
    <NavigationScroll />
    {!signedIn && <PageBackNavigation />}
    {signedIn && !hasOwnHeader && <PublicNavbar />}
    <CompleteProfilePrompt />
    <Layout>
    <Routes>
      <Route path="/invitations" element={<InvitationsPage />} />
      <Route path="/invited-meetings/:meetingId/:view" element={<InvitedMeetingPage />} />
      <Route path="/invited-meetings/:meetingId" element={<InvitedMeetingPage />} />
      <Route path="/pathways" element={<RequireApprovedAccount><PathwaysPage /></RequireApprovedAccount>} />
      <Route path="/manage-pathways" element={<RequireExcomRole role="VPE"><PathwaysPage manage /></RequireExcomRole>} />
      <Route path="/vote/:token" element={<PublicPollPage />} />
      <Route path="/excom-deductions" element={<RequireExcomRole role="President"><ExcomDeductionsPage /></RequireExcomRole>} />
      <Route path="/" element={<LandingPage />} />
      <Route path="/club/:clubId" element={<ClubHomePage />} />
      <Route path="/register-club" element={<RegisterClubPage />} />
      <Route path="/register-president" element={<RegisterPresidentPage />} />
      <Route
        path="/register-excom"
        element={
          <RequireExcomRole role="President">
            <RegisterExcomPage />
          </RequireExcomRole>
        }
      />
      <Route path="/founder-login" element={<FounderLoginPage />} />
      <Route path="/club-review" element={<ClubReviewPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/dashboard"
        element={
          <RequireApprovedAccount>
            <MemberDashboard />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/roles"
        element={
          <RequireApprovedAccount>
            <RoleSelectionPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/agenda"
        element={
          <RequireApprovedAccount>
            <AgendaPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/poll"
        element={
          <RequireApprovedAccount>
            <VotingPollPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/attendance"
        element={
          <RequireExcomRole role="Secretary">
            <AttendancePage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/mom"
        element={
          <RequireExcomRole role="Secretary">
            <MOMPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/minutes"
        element={
          <RequireApprovedAccount>
            <MinutesPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/attendance-log"
        element={
          <RequireApprovedAccount>
            <AttendanceLogPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/photos"
        element={
          <RequireApprovedAccount>
            <PhotoMemoriesPage />
          </RequireApprovedAccount>
        }
      />
      {/* Public — reachable from the club page's navbar without signing
          in, same as the club page itself. */}
      <Route path="/mentors" element={<MentorPage />} />
      <Route path="/past-excom" element={<PastExcomPage />} />
      <Route path="/excom" element={<ExcomPage />} />
      <Route
        path="/achievements"
        element={
          <RequireApprovedAccount>
            <AchievementsPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/profile"
        element={
          <ProfilePage />
        }
      />
      <Route
        path="/feedback"
        element={
          <RequireApprovedAccount>
            <FeedbackPage />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/feedback-inbox"
        element={
          <RequireExcomRole role="President">
            <FeedbackInboxPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/excom-dashboard"
        element={
          <RequireApprovedAccount>
            <ExComDashboard />
          </RequireApprovedAccount>
        }
      />
      <Route
        path="/role-management"
        element={
          <RequireExcomRole role="VPE">
            <RoleManagementPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/agenda-editor"
        element={
          <RequireExcomRole role="VPE">
            <AgendaEditorPage />
          </RequireExcomRole>
        }
      />
      <Route path="/pathway-progress" element={<RequireExcomRole role="VPE"><PathwayProgressPage /></RequireExcomRole>} />
      <Route path="/club-configurations/agenda-defaults" element={
        <RequireExcomRole role="VPE"><AgendaDefaultsPage /></RequireExcomRole>
      } />
      <Route path="/club-configurations" element={
        <RequireExcomRole role="VPE"><ClubConfigurationsPage /></RequireExcomRole>
      } />
      <Route
        path="/assign-mentors"
        element={
          <RequireExcomRole role="VPE">
            <AssignMentorsPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/poll-editor"
        element={
          <RequireExcomRole role="VPE">
            <PollEditorPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/approvals"
        element={
          <RequireExcomRole role="VPM">
            <NewMemberApprovalsPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/renewals"
        element={
          <RequireExcomRole role="Treasurer">
            <RenewalManagementPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/photo-upload"
        element={
          <RequireExcomRole role="VPPR">
            <PhotoUploadPage />
          </RequireExcomRole>
        }
      />
      <Route
        path="/manage-mentors"
        element={
          <RequireExcomRole role="VPPR">
            <ManageMentorsPage />
          </RequireExcomRole>
        }
      />
      <Route path="*" element={<ComingSoon label="Page" />} />
    </Routes>
    </Layout>
      </div>
    </PageHistoryProvider>
  )
}

export default App
