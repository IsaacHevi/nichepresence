'use client'

import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'

// ── Shared types ───────────────────────────────────────────────────────────

export interface Post {
  id: string
  content: string
  posted_at: string
  like_count: number
  reply_count: number
  retweet_count: number
  author_handle: string
  author_display_name: string
  author_profile_image: string
  author_follower_count: number
  source: 'role_model' | 'keyword'
}

// ── Discover feed ──────────────────────────────────────────────────────────

interface DiscoverContextValue {
  posts: Post[]
  loading: boolean
  error: string | null
  lastRefreshed: Date | null
  hasLoaded: boolean
  fetchFeed: () => Promise<void>
}

const DiscoverContext = createContext<DiscoverContextValue | null>(null)

function useDiscoverState(): DiscoverContextValue {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null)
  const [hasLoaded, setHasLoaded] = useState(false)

  const fetchFeed = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/feed/refresh', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        setError('Something went wrong loading your feed. Please try again.')
        setLoading(false)
        setHasLoaded(true)
        return
      }
      setPosts(data.posts ?? [])
      setLastRefreshed(new Date())
      setLoading(false)
      setHasLoaded(true)
    } catch {
      setError('Something went wrong loading your feed. Please try again.')
      setLoading(false)
      setHasLoaded(true)
    }
  }, [])

  return { posts, loading, error, lastRefreshed, hasLoaded, fetchFeed }
}

export function useDiscoverFeed(): DiscoverContextValue {
  const ctx = useContext(DiscoverContext)
  if (!ctx) throw new Error('useDiscoverFeed must be used within FeedProvider')
  return ctx
}

// ── Role models feed ───────────────────────────────────────────────────────

interface RoleModelsFeedContextValue {
  posts: Post[]
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  nextCursor: string | null
  error: string | null
  totalCount: number
  hasLoaded: boolean
  loadInitial: () => Promise<void>
  loadMore: () => Promise<void>
}

const RoleModelsFeedContext = createContext<RoleModelsFeedContextValue | null>(null)

function useRoleModelsFeedState(): RoleModelsFeedContextValue {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [totalCount, setTotalCount] = useState(0)
  const [hasLoaded, setHasLoaded] = useState(false)

  const loadInitial = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/feed/role-models', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        setError('Something went wrong loading your role models feed. Please try again.')
        setLoading(false)
        setHasLoaded(true)
        return
      }
      setPosts(data.posts ?? [])
      setHasMore(Boolean(data.has_more))
      setNextCursor(data.next_cursor ?? null)
      setTotalCount(data.total_count ?? 0)
      setLoading(false)
      setHasLoaded(true)
    } catch {
      setError('Something went wrong loading your role models feed. Please try again.')
      setLoading(false)
      setHasLoaded(true)
    }
  }, [])

  const loadMore = useCallback(async () => {
    if (!nextCursor) return
    setLoadingMore(true)
    try {
      const res = await fetch('/api/feed/role-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cursor: nextCursor }),
      })
      const data = await res.json()
      setLoadingMore(false)
      if (!res.ok) {
        setError('Something went wrong loading your role models feed. Please try again.')
        return
      }
      setPosts(prev => [...prev, ...(data.posts ?? [])])
      setHasMore(Boolean(data.has_more))
      setNextCursor(data.next_cursor ?? null)
      setTotalCount(data.total_count ?? 0)
    } catch {
      setLoadingMore(false)
      setError('Something went wrong loading your role models feed. Please try again.')
    }
  }, [nextCursor])

  return {
    posts, loading, loadingMore, hasMore, nextCursor, error, totalCount, hasLoaded,
    loadInitial, loadMore,
  }
}

export function useRoleModelsFeed(): RoleModelsFeedContextValue {
  const ctx = useContext(RoleModelsFeedContext)
  if (!ctx) throw new Error('useRoleModelsFeed must be used within FeedProvider')
  return ctx
}

// ── Provider ───────────────────────────────────────────────────────────────

export function FeedProvider({ children }: { children: ReactNode }) {
  const discover = useDiscoverState()
  const roleModelsFeed = useRoleModelsFeedState()

  return (
    <DiscoverContext.Provider value={discover}>
      <RoleModelsFeedContext.Provider value={roleModelsFeed}>
        {children}
      </RoleModelsFeedContext.Provider>
    </DiscoverContext.Provider>
  )
}
