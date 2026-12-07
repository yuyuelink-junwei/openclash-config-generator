import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Session, User } from '@supabase/supabase-js'
import { buildAuthRedirectUrl } from './auth-service'
import { toAuthProfile } from './auth-types'

const authServiceMock = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  subscribeToAuthChanges: vi.fn(),
  signUp: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  updatePassword: vi.fn(),
  changePassword: vi.fn(),
  requestPasswordReset: vi.fn(),
}))

vi.mock('./auth-client', () => ({ isSupabaseConfigured: true }))
vi.mock('./auth-service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./auth-service')>()
  return { ...actual, ...authServiceMock }
})

import { useAuthStore } from './auth.store'

const fakeUser = {
  id: 'user-1',
  email: 'user@example.test',
  created_at: '2026-01-01T00:00:00.000Z',
  app_metadata: {},
} as User

const fakeSession = { user: fakeUser, access_token: 'access-token' } as Session

describe('auth URL handling', () => {
  it('keeps email confirmation callbacks under the configured Vite base path', () => {
    expect(buildAuthRedirectUrl('', 'https://example.test', '/openclash-generator/'))
      .toBe('https://example.test/openclash-generator/')
  })

  it('keeps password recovery callbacks under the configured Vite base path', () => {
    expect(buildAuthRedirectUrl('reset-password', 'https://example.test', '/openclash-generator/'))
      .toBe('https://example.test/openclash-generator/reset-password')
  })

  it('does not let a leading slash discard the deployment base path', () => {
    expect(buildAuthRedirectUrl('/reset-password', 'https://example.test', '/openclash-generator/'))
      .toBe('https://example.test/openclash-generator/reset-password')
  })
})

describe('toAuthProfile', () => {
  it('returns null for an absent user', () => {
    expect(toAuthProfile(null)).toBeNull()
  })

  it('defaults ordinary users to the user role', () => {
    expect(toAuthProfile(fakeUser)).toEqual({
      id: 'user-1',
      email: 'user@example.test',
      role: 'user',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('recognizes an admin role only when it comes from app metadata', () => {
    const admin = { ...fakeUser, app_metadata: { role: 'admin' }, user_metadata: { role: 'user' } } as User
    expect(toAuthProfile(admin)?.role).toBe('admin')
  })
})

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    authServiceMock.getCurrentSession.mockResolvedValue(null)
    authServiceMock.subscribeToAuthChanges.mockReturnValue({ unsubscribe: vi.fn() })
    authServiceMock.signUp.mockResolvedValue({ user: fakeUser, session: null })
    authServiceMock.signIn.mockResolvedValue({ user: fakeUser, session: fakeSession })
    authServiceMock.signOut.mockResolvedValue(undefined)
    authServiceMock.updatePassword.mockResolvedValue(fakeUser)
    authServiceMock.changePassword.mockResolvedValue(fakeUser)
    authServiceMock.requestPasswordReset.mockResolvedValue(undefined)
  })

  it('loads the persisted Supabase session during initialization', async () => {
    authServiceMock.getCurrentSession.mockResolvedValue(fakeSession)
    const store = useAuthStore()
    await store.initialize()
    expect(store.isInitialized).toBe(true)
    expect(store.isAuthenticated).toBe(true)
    expect(store.email).toBe('user@example.test')
    expect(authServiceMock.subscribeToAuthChanges).toHaveBeenCalledTimes(1)
  })

  it('sets a session after successful login', async () => {
    const store = useAuthStore()
    await store.login({ email: 'USER@example.test', password: 'a-long-password' })
    expect(store.isAuthenticated).toBe(true)
    expect(store.user?.id).toBe('user-1')
  })

  it('does not create a session for an email awaiting verification', async () => {
    const store = useAuthStore()
    const needsVerification = await store.register({
      email: 'new@example.test',
      password: 'a-long-password',
      inviteCode: 'invite-code',
    })
    expect(needsVerification).toBe(true)
    expect(store.isAuthenticated).toBe(false)
    expect(store.notice).toContain('邮箱验证')
  })

  it('clears only authentication state on logout', async () => {
    const store = useAuthStore()
    await store.login({ email: 'user@example.test', password: 'a-long-password' })
    await store.logout()
    expect(store.user).toBeNull()
    expect(store.session).toBeNull()
    expect(store.notice).toContain('本地配置不会受到影响')
  })

  it('requires the current password for an authenticated password change', async () => {
    const store = useAuthStore()
    await store.changePassword('current-password', 'new-long-password')
    expect(authServiceMock.changePassword).toHaveBeenCalledWith('current-password', 'new-long-password')
  })

  it('sends password recovery requests without exposing account existence', async () => {
    const store = useAuthStore()
    await store.sendPasswordReset('person@example.test')
    expect(store.notice).toContain('如果该邮箱已注册')
    expect(authServiceMock.requestPasswordReset).toHaveBeenCalledWith('person@example.test')
  })
})
