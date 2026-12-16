import { useLocation } from 'react-router-dom'
import LoadingSkeleton from './LoadingSkeleton.jsx'

const pageLayouts = {
  '/dashboard': ['dashboard', 'max-w-6xl'],
  '/roles': ['meeting-table', 'max-w-4xl'],
  '/agenda': ['minutes', 'max-w-4xl'],
  '/poll': ['form', 'max-w-md'],
  '/minutes': ['minutes', 'max-w-3xl'],
  '/attendance-log': ['meeting-table', 'max-w-2xl'],
  '/photos': ['photos', 'max-w-6xl'],
  '/achievements': ['awards', 'max-w-3xl'],
  '/pathways': ['form', 'max-w-4xl'],
  '/feedback': ['form', 'max-w-2xl'],
  '/register-excom': ['form', 'max-w-3xl'],
  '/excom-deductions': ['form', 'max-w-3xl'],
  '/feedback-inbox': ['cards', 'max-w-3xl'],
  '/role-management': ['role-board', 'max-w-6xl'],
  '/pathway-progress': ['cards', 'max-w-5xl'],
  '/agenda-editor': ['agenda', 'max-w-6xl'],
  '/club-configurations': ['form', 'max-w-4xl'],
  '/assign-mentors': ['table', 'max-w-3xl'],
  '/manage-pathways': ['form', 'max-w-4xl'],
  '/attendance': ['meeting-table', 'max-w-2xl'],
  '/mom': ['agenda', 'max-w-3xl'],
  '/poll-editor': ['meeting-table', 'max-w-5xl'],
  '/approvals': ['cards', 'max-w-4xl'],
  '/renewals': ['table', 'max-w-3xl'],
  '/photo-upload': ['card-grid', 'max-w-5xl'],
  '/manage-mentors': ['cards', 'max-w-3xl'],
}

export default function ProtectedPageSkeleton() {
  const { pathname } = useLocation()
  const [layout, width] = pageLayouts['/' + pathname.split('/')[1]] ?? ['form', 'max-w-3xl']
  return <LoadingSkeleton layout={layout} width={width} label="Loading your account" />
}
