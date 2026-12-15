/** The one language the agent replies in. Chosen in Settings, never guessed per message. */
export type ReplyLanguage = 'en' | 'hi' | 'hi-Latn' | 'ar'

export const REPLY_LANGUAGES: { id: ReplyLanguage; label: string; example: string }[] = [
  { id: 'en', label: 'English', example: 'You spent AED 45 today.' },
  { id: 'hi', label: 'हिन्दी', example: 'आज आपने AED 45 खर्च किए।' },
  { id: 'hi-Latn', label: 'Hinglish', example: 'Aaj aapne AED 45 kharch kiye.' },
  { id: 'ar', label: 'العربية', example: 'أنفقت اليوم 45 درهمًا.' },
]

export interface AuthUser {
  id: string
  name: string
  status: string
  email?: string
  review_transactions?: boolean
  timezone?: string
  reply_language?: ReplyLanguage
  avatar_url?: string | null
}

export interface AuthSession extends AuthUser {
  access_token: string
  token_type: string
}

export interface RegisterPayload {
  name: string
  email: string
  password: string
  currency?: string
  timezone?: string
}

export interface LoginPayload {
  email: string
  password: string
}
