import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { isSupabaseConfigured } from './auth-client'
import * as authService from './auth-service'
import { toAuthProfile, type SignInInput, type SignUpInput } from './auth-types'

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return '账号操作失败，请稍后重试。'
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const session = ref<Session | null>(null)
  const isInitialized = ref(false)
  const isLoading = ref(false)
  const error = ref('')
  const notice = ref('')
  const isAuthenticated = computed(() => Boolean(user.value && session.value))
  const email = computed(() => user.value?.email ?? '')
  const profile = computed(() => toAuthProfile(user.value))
  const isConfigured = computed(() => isSupabaseConfigured)

  let unsubscribe: (() => void) | null = null
  let initializationPromise: Promise<void> | null = null

  function applySession(nextSession: Session | null): void {
    session.value = nextSession
    user.value = nextSession?.user ?? null
  }

  function handleAuthChange(
    _event: AuthChangeEvent,
    nextSession: Session | null,
  ): void {
    applySession(nextSession)
  }

  async function initialize(): Promise<void> {
    if (isInitialized.value) return
    if (initializationPromise) return initializationPromise

    initializationPromise = (async () => {
      if (!isSupabaseConfigured) {
        isInitialized.value = true
        initializationPromise = null
        return
      }

      try {
        const currentSession = await authService.getCurrentSession()
        applySession(currentSession)
        if (!unsubscribe) {
          const subscription = authService.subscribeToAuthChanges(handleAuthChange)
          unsubscribe = subscription.unsubscribe
        }
      } catch (caught) {
        error.value = errorMessage(caught)
        applySession(null)
      } finally {
        isInitialized.value = true
        initializationPromise = null
      }
    })()

    return initializationPromise
  }

  async function runAction<T>(action: () => Promise<T>): Promise<T> {
    isLoading.value = true
    error.value = ''
    notice.value = ''
    try {
      return await action()
    } catch (caught) {
      error.value = errorMessage(caught)
      throw caught
    } finally {
      isLoading.value = false
    }
  }

  async function register(input: SignUpInput): Promise<boolean> {
    return runAction(async () => {
      const data = await authService.signUp(input)
      applySession(data.session)
      if (data.session) {
        notice.value = '注册成功，账号已登录。'
        return false
      }
      notice.value = '注册信息已提交。请打开邮箱中的验证链接完成邮箱验证。'
      return true
    })
  }

  async function login(input: SignInInput): Promise<void> {
    await runAction(async () => {
      const result = await authService.signIn(input)
      applySession(result.session)
      if (!result.session) {
        throw new Error('登录未建立有效会话，请确认邮箱已经验证。')
      }
    })
  }

  async function logout(): Promise<void> {
    await runAction(async () => {
      await authService.signOut()
      applySession(null)
      notice.value = '已退出登录。本地配置不会受到影响。'
    })
  }

  async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await runAction(async () => {
      const updatedUser = await authService.changePassword(currentPassword, newPassword)
      user.value = updatedUser
      notice.value = '密码已更新。'
    })
  }

  async function resetPassword(newPassword: string): Promise<void> {
    await runAction(async () => {
      const updatedUser = await authService.updatePassword(newPassword)
      user.value = updatedUser
      notice.value = '密码已更新。'
    })
  }

  async function sendPasswordReset(emailAddress: string): Promise<void> {
    await runAction(async () => {
      await authService.requestPasswordReset(emailAddress)
      notice.value = '如果该邮箱已注册，系统将发送密码重置邮件。请检查收件箱。'
    })
  }

  function clearMessages(): void {
    error.value = ''
    notice.value = ''
  }

  return {
    user,
    session,
    isInitialized,
    isLoading,
    error,
    notice,
    isAuthenticated,
    email,
    profile,
    isConfigured,
    initialize,
    register,
    login,
    logout,
    changePassword,
    resetPassword,
    sendPasswordReset,
    clearMessages,
  }
})
