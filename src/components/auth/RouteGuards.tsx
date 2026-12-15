import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

function AuthLoading() {
  return <main className="grid min-h-screen place-items-center bg-white dark:bg-[#0b0b0d]"><div className="size-5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-white" /></main>
}

export function ProtectedRoute() {
  const { user, isLoading } = useAuth()
  if (isLoading) return <AuthLoading />
  return user ? <Outlet /> : <Navigate to="/login" replace />
}

export function PublicOnlyRoute() {
  const { user, isLoading } = useAuth()
  if (isLoading) return <AuthLoading />
  return user ? <Navigate to="/app" replace /> : <Outlet />
}
