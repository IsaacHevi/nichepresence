'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import PostCard from '@/components/feed/PostCard'
import FeedTabs from '@/components/ui/FeedTabs'
import { useDiscoverFeed } from '@/lib/feed-context'

// ── Utilities ──────────────────────────────────────────────────────────────

function formatLastUpdated(date: Date): string {
  const diffMinutes = Math.floor((Date.now() - date.getTime()) / (1000 * 60))
  if (diffMinutes < 1) return 'just now'
  if (diffMinutes === 1) return '1 minute ago'
  if (diffMinutes < 60) return `${diffMinutes} minutes ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours === 1) return '1 hour ago'
  return `${diffHours} hours ago`
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin flex-shrink-0" />
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function DiscoverPage() {
  const { posts, loading, error, lastRefreshed, hasLoaded, fetchFeed } = useDiscoverFeed()
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!hasLoaded) fetchFeed()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoaded])

  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 60_000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-4">
      <FeedTabs />
      <p className="text-sm text-[#9ca3af]">
        Posts from your niche and role models, refreshed on demand.
      </p>

      {(!hasLoaded || loading) && posts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-[#9ca3af] text-sm">
          <Spinner />
          Loading your feed…
        </div>
      ) : error ? (
        <div className="border border-[#2a2a2a] rounded-xl p-10 text-center space-y-4">
          <p className="text-[#9ca3af] text-sm leading-relaxed">
            Something went wrong loading your feed. Please try again.
          </p>
          <button
            onClick={fetchFeed}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium rounded-lg transition-colors"
          >
            Try again
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="border border-[#2a2a2a] rounded-xl p-10 text-center space-y-4">
          <p className="text-[#9ca3af] text-sm leading-relaxed max-w-sm mx-auto">
            No posts found in the last 24 hours. This could mean your role models haven&apos;t posted
            recently, or you haven&apos;t added any role models yet.
          </p>
          <Link
            href="/role-models"
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium rounded-lg transition-colors"
          >
            Add Role Models →
          </Link>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-end">
            <button
              onClick={fetchFeed}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors flex-shrink-0"
            >
              {loading ? <><Spinner /> Refreshing…</> : 'Refresh Feed'}
            </button>
          </div>

          {lastRefreshed && (
            <p className="text-xs text-[#9ca3af]">Last updated: {formatLastUpdated(lastRefreshed)}</p>
          )}

          <div className="space-y-3">
            {posts.map(post => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>

          <p className="text-xs text-[#9ca3af] text-center pt-2">
            Showing {posts.length} posts from the last 24 hours
          </p>
        </>
      )}
    </div>
  )
}
