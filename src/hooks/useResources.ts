import { useEffect, useState } from 'react'
import { getAccounts, getCategories, getPeople } from '../services/api/resources'
import type { Account, Category, Person } from '../types/resources'

export interface Resources { accounts: Account[]; categories: Category[]; people: Person[] }

let cached: Promise<Resources> | null = null

/** Accounts, categories and people, fetched once per page load and shared by every caller. */
export function loadResources(refresh = false): Promise<Resources> {
  if (!cached || refresh) {
    cached = Promise.all([getAccounts(), getCategories(), getPeople()])
      .then(([accounts, categories, people]) => ({ accounts, categories, people }))
      .catch((error) => { cached = null; throw error })
  }
  return cached
}

export function useResources(enabled = true) {
  const [resources, setResources] = useState<Resources>()
  useEffect(() => {
    if (!enabled) return
    let active = true
    loadResources().then((next) => { if (active) setResources(next) }).catch(() => undefined)
    return () => { active = false }
  }, [enabled])
  return resources
}
