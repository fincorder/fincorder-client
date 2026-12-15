import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { AuthShell } from '../../components/auth/AuthShell'
import { TextField } from '../../components/ui/TextField'
import { ApiError } from '../../services/api/client'
import { register } from '../../services/api/auth'
import { useAuth } from '../../context/AuthContext'

const CURRENCIES = [
  ['AED', 'AED · UAE dirham'],
  ['INR', 'INR · Indian rupee'],
  ['SAR', 'SAR · Saudi riyal'],
  ['USD', 'USD · US dollar'],
  ['EUR', 'EUR · Euro'],
  ['GBP', 'GBP · British pound'],
] as const

function browserTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return undefined }
}

function guessCurrency(timezone?: string) {
  if (timezone === 'Asia/Dubai' || timezone === 'Asia/Muscat') return 'AED'
  if (timezone === 'Asia/Riyadh') return 'SAR'
  if (timezone === 'Asia/Kolkata' || timezone === 'Asia/Calcutta') return 'INR'
  if (timezone?.startsWith('Europe/London')) return 'GBP'
  if (timezone?.startsWith('Europe/')) return 'EUR'
  if (timezone?.startsWith('America/')) return 'USD'
  return 'INR'
}

export function SignupPage() {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirmPassword, setConfirmPassword] = useState('')
  const [timezone] = useState(browserTimezone); const [currency, setCurrency] = useState(() => guessCurrency(browserTimezone()))
  const [error, setError] = useState(''); const [isLoading, setIsLoading] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    if (password.length < 8) { setError('Your password must be at least 8 characters.'); return }
    if (password !== confirmPassword) { setError('The passwords do not match.'); return }
    setIsLoading(true)
    try {
      await register({ name, email, password, currency, timezone })
      await signIn({ email, password })
      navigate('/app')
    } catch (requestError) { setError(requestError instanceof ApiError ? requestError.message : 'Unable to connect to Fincorder.') }
    finally { setIsLoading(false) }
  }

  return (
    <AuthShell title="Create your account" description="Takes less than a minute." footer={<>Already have an account? <Link className="font-medium text-zinc-900 underline underline-offset-2 dark:text-white" to="/login">Sign in</Link></>}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField id="name" label="Name" type="text" value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name" autoFocus />
        <TextField id="signup-email" label="Email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
        <TextField id="signup-password" label="Password" type="password" placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="new-password" />
        <TextField id="confirm-password" label="Confirm password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required autoComplete="new-password" />
        <div>
          <label htmlFor="signup-currency" className="label">Main currency</label>
          <select id="signup-currency" value={currency} onChange={(event) => setCurrency(event.target.value)} className="field">
            {CURRENCIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </div>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <button disabled={isLoading} className="btn btn-primary h-10 w-full">{isLoading ? <LoaderCircle className="animate-spin" size={16} /> : 'Create account'}</button>
      </form>
    </AuthShell>
  )
}
