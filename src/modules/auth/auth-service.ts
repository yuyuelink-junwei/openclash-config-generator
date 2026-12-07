import type {
  AuthChangeEvent,
  Session,
  User,
} from '@supabase/supabase-js'
import { getSupabaseClient } from './auth-client'
import type { SignInInput, SignUpInput } from './auth-types'

function ensureTrailingSlash(value: string): string {
  return value.endsWith('/') ? value : `${value}/`
}

/**
 * Builds an absolute callback URL while respecting Vite's deployment base.
 * The optional arguments make this function deterministic in unit tests.
 */
export function buildAuthRedirectUrl(
  path = '',
  origin = window.location.origin,
  baseUrl = import.meta.env.BASE_URL,
): string {
  const normalizedBase = ensureTrailingSlash(baseUrl || '/')
  const base = new URL(normalizedBase, origin)
  const normalizedPath = path.replace(/^\/+/, '')
  return new URL(normalizedPath, base).toString()
}

export function getEmailConfirmationRedirectUrl(): string {
  return buildAuthRedirectUrl()
}

export function getPasswordRecoveryRedirectUrl(): string {
  return buildAuthRedirectUrl('reset-password')
}

export async function signUp(input: SignUpInput): Promise<{ user: User | null; session: Session | null }> {
  const { data, error } = await getSupabaseClient().auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      emailRedirectTo: getEmailConfirmationRedirectUrl(),
      data: {
        invite_code: input.inviteCode.trim(),
      },
    },
  })

  if (error) throw error
  return data
}

export async function signIn(input: SignInInput): Promise<{
  user: User | null
  session: Session | null
}> {
  const { data, error } = await getSupabaseClient().auth.signInWithPassword({
    email: input.email.trim().toLowerCase(),
    password: input.password,
  })

  if (error) throw error
  return data
}

export async function signOut(): Promise<void> {
  const { error } = await getSupabaseClient().auth.signOut()
  if (error) throw error
}

export async function updatePassword(password: string): Promise<User> {
  const { data, error } = await getSupabaseClient().auth.updateUser({ password })
  if (error) throw error
  if (!data.user) throw new Error('密码更新后未返回用户信息')
  return data.user
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<User> {
  const client = getSupabaseClient()
  const { data: currentUserData, error: currentUserError } = await client.auth.getUser()
  if (currentUserError) throw currentUserError

  const email = currentUserData.user.email
  if (!email) throw new Error('当前账号没有可用邮箱，无法重新验证身份。')

  const { error: reauthenticationError } = await client.auth.signInWithPassword({
    email,
    password: currentPassword,
  })
  if (reauthenticationError) throw reauthenticationError

  return updatePassword(newPassword)
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await getSupabaseClient().auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo: getPasswordRecoveryRedirectUrl() },
  )
  if (error) throw error
}

export async function getCurrentSession(): Promise<Session | null> {
  const { data, error } = await getSupabaseClient().auth.getSession()
  if (error) throw error
  return data.session
}

export function subscribeToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
): { unsubscribe: () => void } {
  const { data } = getSupabaseClient().auth.onAuthStateChange(callback)
  return data.subscription
}
