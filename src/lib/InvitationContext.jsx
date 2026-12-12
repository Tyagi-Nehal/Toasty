import { createContext, useContext } from 'react'
export const InvitationContext = createContext(null)
export function useInvitation() { return useContext(InvitationContext) }
