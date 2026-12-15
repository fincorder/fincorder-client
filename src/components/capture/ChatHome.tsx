import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { useComposer } from '../../context/ComposerContext'
import { ONBOARDING_STEPS, type OnboardingStep } from '../../hooks/useOnboarding'
import { getCapabilities, type Capability } from '../../services/api/agent'

// What the "Try it" button does for each getting-started step. Logging only fills the
// composer so nobody saves a made-up expense; the others are safe to send.
const TRY: Record<OnboardingStep, { label: string; fill?: string; send?: string; to?: string }> = {
  log: { label: 'Try it', fill: 'lunch 45' },
  ask: { label: 'Try it', send: 'How much did I spend today?' },
  plan: { label: 'Try it', send: 'Help me save 2,000 by June' },
  explore: { label: 'Open Plan', to: '/app/plan' },
}

export function Chip({ text, onClick, strong = false }: { text: string; onClick: () => void; strong?: boolean }) {
  return <button type="button" onClick={onClick} className={['rounded-full border px-3 py-1 text-[13px] transition-colors', strong ? 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700 dark:border-white dark:bg-white dark:text-zinc-900' : 'border-zinc-200 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800'].join(' ')}>{text}</button>
}

export function CapabilityGroups({ groups }: { groups: Capability[] }) {
  const composer = useComposer()
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {groups.map((group) => (
        <div key={group.group} className="rounded-xl border border-zinc-200 p-3.5 text-left dark:border-zinc-800">
          <p className="text-sm font-medium">{group.group}</p>
          <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">{group.description}</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">{group.examples.map((example) => <Chip key={example} text={example} onClick={() => composer?.fill(example)} />)}</div>
        </div>
      ))}
    </div>
  )
}

interface ChatHomeProps { firstName?: string; done: OnboardingStep[]; finished: boolean; onDismiss: () => void }

/** The empty chat: a short getting-started checklist, then everything the agent can do. */
export function ChatHome({ firstName, done, finished, onDismiss }: ChatHomeProps) {
  const composer = useComposer()
  const [groups, setGroups] = useState<Capability[]>([])
  useEffect(() => { void getCapabilities().then(setGroups).catch(() => undefined) }, [])
  const next = ONBOARDING_STEPS.find((step) => !done.includes(step.id))

  return (
    <div className="flex flex-1 flex-col justify-center gap-6 pb-6">
      <div className="text-center">
        <h2 className="text-2xl font-semibold tracking-tight">{firstName ? `Hi ${firstName}, I'm your money agent` : "I'm your money agent"}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500 dark:text-zinc-400">Just type or talk. I log what you spend, answer questions about it, plan budgets and goals, and remind people who owe you. Write in English, Hindi or Arabic, even in English letters.</p>
      </div>

      {!finished && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">Get started · {done.length} of {ONBOARDING_STEPS.length}</p>
            <button type="button" onClick={onDismiss} aria-label="Hide getting started" className="icon-btn size-7"><X size={14} /></button>
          </div>
          <ol className="space-y-1">
            {ONBOARDING_STEPS.map((step) => {
              const complete = done.includes(step.id)
              const action = TRY[step.id]
              return (
                <li key={step.id} className="flex items-center gap-3 py-1.5">
                  <span className={['grid size-5 shrink-0 place-items-center rounded-full border text-[11px]', complete ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-zinc-300 dark:border-zinc-600'].join(' ')}>{complete && <Check size={12} strokeWidth={3} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className={['text-sm', complete ? 'text-zinc-400 line-through' : ''].join(' ')}>{step.title}</p>
                    {!complete && <p className="text-xs text-zinc-500 dark:text-zinc-400">{step.hint}</p>}
                  </div>
                  {!complete && (action.to
                    ? <Link to={action.to} className={['rounded-full border px-3 py-1 text-[13px]', step.id === next?.id ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900' : 'border-zinc-200 dark:border-zinc-700'].join(' ')}>{action.label}</Link>
                    : <Chip text={action.label} strong={step.id === next?.id} onClick={() => action.send ? composer?.send(action.send) : composer?.fill(action.fill ?? '')} />)}
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {groups.length > 0 && <CapabilityGroups groups={groups} />}
    </div>
  )
}
