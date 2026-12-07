import type { Session, User } from '@supabase/supabase-js'

export type AppRole = 'user' | 'admin'

export interface AuthProfile {
  id: string
  email: string
  role: AppRole
  createdAt: string | null
}

export interface AuthStateSnapshot {
  user: User | null
  session: Session | null
  initialized: boolean
}

export interface SignUpInput {
  email: string
  password: string
  inviteCode: string
}

export interface SignInInput {
  email: string
  password: string
}

export interface PasswordResetInput {
  password: string
}

export interface AuthActionMessage {
  message: string
}

export function toAuthProfile(user: User | null): AuthProfile | null {
  if (!user) return null

  const roleValue = user.app_metadata?.role
  const role: AppRole = roleValue === 'admin' ? 'admin' : 'user'

  return {
    id: user.id,
    email: user.email ?? '',
    role,
    createdAt: user.created_at ?? null,
  }
}
