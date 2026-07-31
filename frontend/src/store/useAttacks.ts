import { create } from 'zustand'
import { api } from '@/lib/api'
import type { AttackProfile } from '@/types'
import { FALLBACK_ATTACK_PROFILES } from '@/features/eve/attackFallback'

interface AttackStore {
  attacks: AttackProfile[]
  attackMap: Record<string, AttackProfile>
  loading: boolean
  loaded: boolean
  error: string | null

  fetchAttacks: () => Promise<AttackProfile[]>
  getAttack: (keyOrAlias: string) => AttackProfile
  resolveKey: (keyOrAlias: string) => string
}

const ALIAS_MAP: Record<string, string> = {
  none: 'no_eve',
  fractional_intercept: 'fractional',
  pns: 'photon_number_splitting',
  mitm: 'man_in_the_middle',
}

function buildAttackMap(data: AttackProfile[]): Record<string, AttackProfile> {
  const attackMap: Record<string, AttackProfile> = {}
  data.forEach((item) => {
    const id = item.id || item.key
    attackMap[id] = item
    attackMap[item.key] = item
    item.aliases?.forEach((alias) => {
      attackMap[alias] = item
    })
  })
  return attackMap
}

function seedFromFallback(): Pick<AttackStore, 'attacks' | 'attackMap'> {
  return {
    attacks: FALLBACK_ATTACK_PROFILES,
    attackMap: buildAttackMap(FALLBACK_ATTACK_PROFILES),
  }
}

const fallbackSeed = seedFromFallback()

export const useAttacks = create<AttackStore>((set, get) => ({
  attacks: fallbackSeed.attacks,
  attackMap: fallbackSeed.attackMap,
  loading: false,
  loaded: false,
  error: null,

  fetchAttacks: async () => {
    if (get().loading) return get().attacks
    set({ loading: true, error: null })
    try {
      const data = await api.attacks()
      const attackMap = buildAttackMap(data)
      set({ attacks: data, attackMap, loading: false, loaded: true })
      return data
    } catch (err) {
      console.error('Failed to fetch attacks from API:', err)
      const seed = seedFromFallback()
      set({
        ...seed,
        error: String(err),
        loading: false,
        loaded: false,
      })
      return seed.attacks
    }
  },

  resolveKey: (keyOrAlias: string) => {
    const canonical = ALIAS_MAP[keyOrAlias] || keyOrAlias
    const profile = get().attackMap[canonical] || get().attackMap[keyOrAlias]
    return profile ? profile.key : keyOrAlias
  },

  getAttack: (keyOrAlias: string) => {
    const state = get()
    return (
      state.attackMap[keyOrAlias] ||
      state.attackMap[ALIAS_MAP[keyOrAlias] || ''] ||
      state.attacks[0]
    )
  },
}))
