import { Sparkles } from 'lucide-react'
import { useComposer } from '../../context/ComposerContext'
import type { Suggestion } from '../../services/api/agent'

/** Two to four next-best things to ask, chosen from the user's own data. */
export function SuggestionRow({ suggestions, disabled }: { suggestions: Suggestion[]; disabled?: boolean }) {
  const composer = useComposer()
  if (!suggestions.length) return null
  return (
    <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]" aria-label="Suggestions">
      <Sparkles size={14} className="shrink-0 text-zinc-400" />
      {suggestions.map((suggestion) => (
        <button key={suggestion.label} type="button" disabled={disabled} onClick={() => suggestion.send ? composer?.send(suggestion.prompt) : composer?.fill(suggestion.prompt)} className="shrink-0 whitespace-nowrap rounded-full border border-zinc-200 px-3 py-1 text-[13px] text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-white">{suggestion.label}</button>
      ))}
    </div>
  )
}
