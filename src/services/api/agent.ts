import { apiRequest } from './client'
import type { ActionResult, AgentAction, AgentOverview } from '../../types/agent'

export interface Inbox { pending: number; actions: AgentAction[] }

/** Tell the shell (nav badge) and any open Plan page that the inbox changed. */
export function notifyInboxChanged() {
  window.dispatchEvent(new Event('fincorder:inbox'))
}

export function getInbox(refresh = true) {
  return apiRequest<Inbox>(`/agent/inbox?refresh=${refresh}`)
}

export function scanNow() {
  return apiRequest<Inbox>('/agent/scan', { method: 'POST' })
}

export function getOverview() {
  return apiRequest<AgentOverview>('/agent/overview')
}

export async function approveAction(id: string) {
  const response = await apiRequest<{ action: AgentAction; result: ActionResult }>(`/agent/actions/${id}/approve`, { method: 'POST' })
  notifyInboxChanged()
  return response
}

export async function dismissAction(id: string) {
  const response = await apiRequest<{ action: AgentAction; result: ActionResult }>(`/agent/actions/${id}/dismiss`, { method: 'POST' })
  notifyInboxChanged()
  return response
}

export function deleteBudget(id: string) {
  return apiRequest<void>(`/agent/budgets/${id}`, { method: 'DELETE' })
}

export function archiveGoal(id: string) {
  return apiRequest<void>(`/agent/goals/${id}/archive`, { method: 'POST' })
}

export interface Suggestion { label: string; prompt: string; send: boolean }
export interface Capability { group: string; description: string; examples: string[] }

export function getSuggestions() {
  return apiRequest<{ suggestions: Suggestion[] }>('/agent/suggestions')
}

let capabilities: Promise<Capability[]> | null = null
export function getCapabilities() {
  capabilities ??= apiRequest<{ capabilities: Capability[] }>('/agent/capabilities').then((r) => r.capabilities).catch((error) => { capabilities = null; throw error })
  return capabilities
}
