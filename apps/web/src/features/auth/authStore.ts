import type { Principal, TokenResponse } from '@ehim/contracts'
import { create } from 'zustand'

type AuthState = {
  accessToken: string | null
  principal: Principal | null
  isHydrating: boolean
  setSession: (tokenResponse: TokenResponse) => void
  clearSession: () => void
  setHydrating: (value: boolean) => void
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  principal: null,
  isHydrating: true,
  setSession: (tokenResponse) => set({
    accessToken: tokenResponse.accessToken,
    principal: tokenResponse.principal,
    isHydrating: false,
  }),
  clearSession: () => set({ accessToken: null, principal: null, isHydrating: false }),
  setHydrating: (value) => set({ isHydrating: value }),
}))
