import { useCallback, useState } from 'react'

export type OnboardingStep = 'log' | 'ask' | 'plan' | 'explore'

export const ONBOARDING_STEPS: { id: OnboardingStep; title: string; hint: string }[] = [
  { id: 'log', title: 'Log an expense', hint: 'Type it like a text, "lunch 45", then save it' },
  { id: 'ask', title: 'Ask about your money', hint: '"How much did I spend today?"' },
  { id: 'plan', title: 'Let the agent plan for you', hint: '"Help me save 2,000 by June"' },
  { id: 'explore', title: 'Meet your Plan page', hint: 'Budgets, goals, bills and reminders live there' },
]

const key = (userId?: string) => `fincorder_onboarding_${userId ?? 'anon'}`

function read(userId?: string): OnboardingStep[] {
  try { return JSON.parse(localStorage.getItem(key(userId)) ?? '[]') as OnboardingStep[] } catch { return [] }
}

/** Marks a getting-started step as done from anywhere (e.g. opening the Plan page). */
export function completeOnboardingStep(userId: string | undefined, step: OnboardingStep) {
  const done = read(userId)
  if (!done.includes(step)) localStorage.setItem(key(userId), JSON.stringify([...done, step]))
}

export function useOnboarding(userId?: string) {
  const [done, setDone] = useState<OnboardingStep[]>(() => read(userId))
  const complete = useCallback((step: OnboardingStep) => {
    completeOnboardingStep(userId, step)
    setDone(read(userId))
  }, [userId])
  const dismiss = useCallback(() => {
    ONBOARDING_STEPS.forEach((step) => completeOnboardingStep(userId, step.id))
    setDone(read(userId))
  }, [userId])
  return { done, complete, dismiss, finished: ONBOARDING_STEPS.every((step) => done.includes(step.id)) }
}
