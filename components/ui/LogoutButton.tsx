'use client'

import { useState } from 'react'

export default function LogoutButton() {
  const [loading, setLoading] = useState(false)

  function handleLogout() {
    setLoading(true)
    window.location.href = '/api/auth/logout'
  }

  return (
    <button
      onClick={handleLogout}
      disabled={loading}
      className="text-sm text-[#9ca3af] hover:text-[#f5f5f5] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      {loading ? 'Signing out…' : 'Sign out'}
    </button>
  )
}
