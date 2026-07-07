'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import PostCard from '@/components/feed/PostCard'
import FeedTabs from '@/components/ui/FeedTabs'
import { useRoleModelsFeed } from '@/lib/feed-context'

// ── Sub-components ─────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin flex-shrink-0" />
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function RoleModelsFeedPage() {
  const {
    posts, loading, loadingMore, hasMore, error, totalCount, hasLoaded,
    loadInitial, loadMore,
  } = useRoleModelsFeed()

  useEffect(() => {
    if (!hasLoaded) loadInitial()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoaded])

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-4">
      <FeedTabs />
      <p className="text-sm text-[#9ca3af]">
        Posts from accounts you follow. Loads fresh each time you visit.
      </p>

      {!hasLoaded || loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-[#9ca3af] text-sm">
          <Spinner />
          Loading posts from your role models…
        </div>
      ) : error ? (
        <div className="border border-[#2a2a2a] rounded-xl p-10 text-center space-y-4">
          <p className="text-[#9ca3af] text-sm leading-relaxed">
            Something went wrong loading your role models feed. Please try again.
          </p>
          <button
            onClick={loadInitial}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium rounded-lg transition-colors"
          >
            Try again
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="border border-[#2a2a2a] rounded-xl p-10 text-center space-y-4">
          <p className="text-[#9ca3af] text-sm leading-relaxed max-w-sm mx-auto">
            Your role models haven&apos;t posted in the last 24 hours, or you haven&apos;t added any role
            models yet.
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
          <p className="text-xs text-[#9ca3af]">
            Showing {posts.length} of {totalCount} posts from the last 24 hours
          </p>

          <div className="space-y-3">
            {posts.map(post => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>

          {hasMore ? (
            <div className="flex justify-center pt-2">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors"
              >
                {loadingMore ? <><Spinner /> Loading…</> : 'Load more'}
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#9ca3af] text-center pt-2">
              You&apos;ve seen all posts from the last 24 hours.
            </p>
          )}
        </>
      )}
    </div>
  )
}
