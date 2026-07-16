'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function SignupPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { data, error: signUpError } = await supabase.auth.signUp({ email, password })

    if (signUpError) {
      setError(signUpError.message)
      setLoading(false)
      return
    }

    // If email confirmation is required, signUp() succeeds but returns no
    // session — sending the user into onboarding here would let them fill
    // out the whole flow before failing at the last step with no session.
    if (!data.session) {
      setCheckEmail(true)
      setLoading(false)
      return
    }

    // Profile row is created automatically by a Supabase database trigger
    // (handle_new_user on auth.users INSERT), so no manual insert needed here.
    router.push('/onboarding')
    router.refresh()
  }

  if (checkEmail) {
    return (
      <div className="w-full max-w-sm">
        <div className="bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl p-8 text-center space-y-3">
          <h1 className="text-2xl font-semibold text-[#f5f5f5]">Check your email</h1>
          <p className="text-[#9ca3af] text-sm">
            We sent a confirmation link to <span className="text-[#f5f5f5]">{email}</span>.
            Click it to activate your account, then log in to continue.
          </p>
          <Link
            href="/login"
            className="inline-block mt-2 text-[#7c3aed] hover:text-[#6d28d9] font-medium text-sm transition-colors"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full max-w-sm">
      <div className="bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl p-8">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold text-[#f5f5f5]">Create your account</h1>
          <p className="text-[#9ca3af] text-sm mt-1">Start growing on X through strategic commenting</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-sm font-medium text-[#f5f5f5]">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="w-full px-3 py-2.5 bg-[#0f0f0f] border border-[#2a2a2a] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-sm font-medium text-[#f5f5f5]">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
              placeholder="••••••••"
              minLength={6}
              className="w-full px-3 py-2.5 bg-[#0f0f0f] border border-[#2a2a2a] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed] transition-colors"
            />
            <p className="text-[#9ca3af] text-xs">Minimum 6 characters</p>
          </div>

          {error && (
            <p className="text-[#ef4444] text-sm bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-sm rounded-lg transition-colors"
          >
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="text-center text-sm text-[#9ca3af] mt-6">
          Already have an account?{' '}
          <Link href="/login" className="text-[#7c3aed] hover:text-[#6d28d9] font-medium transition-colors">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
