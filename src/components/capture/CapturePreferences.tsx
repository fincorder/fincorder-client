import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { REPLY_LANGUAGES, type ReplyLanguage } from '../../types/auth'

function Row({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-4">
      <div className="min-w-0"><p className="text-sm font-medium">{title}</p><p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">{description}</p></div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export function CapturePreferences() {
  const { user, savePreferences } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const reviewEnabled = user?.review_transactions !== false
  const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const replyLanguage = user?.reply_language ?? 'en'

  async function update(preferences: { review_transactions?: boolean; timezone?: string; reply_language?: ReplyLanguage }) {
    setSaving(true)
    setError('')
    try { await savePreferences(preferences) }
    catch { setError('Could not save your preference. Please try again.') }
    finally { setSaving(false) }
  }

  return <>
    <div className="py-4">
      <p className="text-sm font-medium">Reply language</p>
      <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">The agent always answers in this language. You can write in English, Hindi or Arabic, including Hindi or Arabic typed in English letters.</p>
      <div className="segmented mt-3 flex w-full max-w-md" role="radiogroup" aria-label="Reply language">
        {REPLY_LANGUAGES.map((option) => <button key={option.id} type="button" role="radio" aria-checked={replyLanguage === option.id} disabled={saving} onClick={() => void update({ reply_language: option.id })} className={['segment flex-1', replyLanguage === option.id ? 'segment-active' : ''].join(' ')}>{option.label}</button>)}
      </div>
      <p className="mt-2 text-xs text-zinc-400" dir="auto">e.g. “{REPLY_LANGUAGES.find((option) => option.id === replyLanguage)?.example}”</p>
    </div>
    <Row title="Review before saving" description={reviewEnabled ? 'You confirm each transaction before it is saved.' : 'Clear entries save right away, with an Undo button. Unclear ones still ask you.'}>
      <button
        type="button"
        role="switch"
        aria-checked={reviewEnabled}
        aria-label="Review before saving"
        disabled={saving}
        onClick={() => void update({ review_transactions: !reviewEnabled })}
        className={['relative inline-flex h-6 w-10 items-center rounded-full p-0.5 transition-colors disabled:opacity-60', reviewEnabled ? 'bg-zinc-900 dark:bg-white' : 'bg-zinc-200 dark:bg-zinc-700'].join(' ')}
      >
        <span className={['size-5 rounded-full bg-white shadow-sm transition-transform dark:bg-zinc-900', reviewEnabled ? 'translate-x-4' : 'translate-x-0'].join(' ')} />
      </button>
    </Row>
    <Row title="Timezone" description={`Used to understand “today” and “yesterday”. Currently ${user?.timezone ?? 'UTC'}.`}>
      {user?.timezone !== deviceTimezone && <button type="button" disabled={saving} onClick={() => void update({ timezone: deviceTimezone })} className="btn btn-secondary h-8">Use {deviceTimezone}</button>}
    </Row>
    {error && <p role="alert" className="alert-error">{error}</p>}
  </>
}
