import { createContext, useContext } from 'react'

/** Lets any chip in the chat (home examples, suggestions, answer cards) fill or send a message. */
export interface ComposerActions {
  fill: (text: string) => void
  send: (text: string) => void
}

export const ComposerContext = createContext<ComposerActions | null>(null)

export function useComposer() {
  return useContext(ComposerContext)
}
