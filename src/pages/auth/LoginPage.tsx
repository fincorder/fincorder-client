import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { AuthShell } from '../../components/auth/AuthShell'
import { TextField } from '../../components/ui/TextField'
import { ApiError } from '../../services/api/client'
import { useAuth } from '../../context/AuthContext'

export function LoginPage() {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setIsLoading(true)
    try {
      await signIn({ email, password })
      navigate('/app')
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Unable to connect to Fincorder.')
    } finally { setIsLoading(false) }
  }

  return (
    <AuthShell title="Welcome back" description="Sign in to your Fincorder account." footer={<>New here? <Link className="font-medium text-zinc-900 underline underline-offset-2 dark:text-white" to="/signup">Create an account</Link></>}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField id="email" label="Email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" autoFocus />
        <TextField id="password" label="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" />
        {error && <p role="alert" className="alert-error">{error}</p>}
        <button disabled={isLoading} className="btn btn-primary h-10 w-full">{isLoading ? <LoaderCircle className="animate-spin" size={16} /> : 'Sign in'}</button>
      </form>
    </AuthShell>
  )
}
