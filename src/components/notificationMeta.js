import { UserCheck, FileText, Vote, CreditCard, CheckCircle2, ClipboardList, HeartHandshake } from 'lucide-react'

export const notificationIcons = {
  role_assigned: UserCheck,
  agenda_updated: FileText,
  evaluation_submitted: ClipboardList,
  poll_released: Vote,
  renewal_confirmed: CreditCard,
  account_approved: CheckCircle2,
  visit_request: HeartHandshake,
}

export const defaultNotificationIcon = ClipboardList
