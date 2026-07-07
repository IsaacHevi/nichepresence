import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const TWITTER_BASE = 'https://api.twitterapi.io'
const PAGE_SIZE = 30
const ONE_DAY_MS = 24 * 60 * 60 * 1000

// ── Types ──────────────────────────────────────────────────────────────────

interface RawTweetAuthor {
  userName: string
  name: string
  profilePicture: string
  followers: number
}

interface RawTweet {
  id: string
  text: string
  createdAt: string
  isReply: boolean
  likeCount: number
  replyCount: number
  retweetCount: number
  author: RawTweetAuthor
}

interface FeedPost {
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
  source: 'role_model'
}

// ── Helpers ──────────────────────────────────────────────────────────────

function extractTweets(data: unknown): RawTweet[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = data as any
  if (Array.isArray(d?.tweets)) return d.tweets
  if (Array.isArray(d?.data?.tweets)) return d.data.tweets
  if (Array.isArray(d?.data)) return d.data
  return []
}

function isWithinLast24Hours(createdAt: string): boolean {
  const postedTime = new Date(createdAt).getTime()
  if (Number.isNaN(postedTime)) return false
  return Date.now() - postedTime <= ONE_DAY_MS
}

function passesFilters(tweet: RawTweet): boolean {
  if (tweet.isReply) return false
  if ((tweet.text ?? '').startsWith('RT ')) return false
  if (!isWithinLast24Hours(tweet.createdAt)) return false
  return true
}

function toFeedPost(tweet: RawTweet): FeedPost {
  return {
    id: tweet.id,
    content: tweet.text,
    posted_at: tweet.createdAt,
    like_count: tweet.likeCount ?? 0,
    reply_count: tweet.replyCount ?? 0,
    retweet_count: tweet.retweetCount ?? 0,
    author_handle: tweet.author?.userName ?? '',
    author_display_name: tweet.author?.name ?? '',
    author_profile_image: tweet.author?.profilePicture ?? '',
    author_follower_count: tweet.author?.followers ?? 0,
    source: 'role_model',
  }
}

// ── Route ──────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {

    // ── Step 1: Get user context ─────────────────────────────────────────

    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    let cursor: string | null = null
    try {
      const body = await request.json()
      if (typeof body?.cursor === 'string') cursor = body.cursor
    } catch {
      // No body — first load
    }

    const { data: roleModelRows } = await supabase
      .from('role_models')
      .select('x_handle')
      .eq('user_id', user.id)

    const roleModelHandles = (roleModelRows ?? []).map((r: { x_handle: string }) => r.x_handle)

    if (roleModelHandles.length === 0) {
      return NextResponse.json({ posts: [], has_more: false, next_cursor: null, total_count: 0 })
    }

    const twitterHeaders = { 'x-api-key': process.env.TWITTER_API_KEY! }

    // ── Step 2: Fetch posts from all role models ──────────────────────────

    const postsMap = new Map<string, FeedPost>()

    for (let i = 0; i < roleModelHandles.length; i += 5) {
      const batch = roleModelHandles.slice(i, i + 5)
      await Promise.all(
        batch.map(async (handle) => {
          try {
            const res = await fetch(
              `${TWITTER_BASE}/twitter/user/last_tweets?userName=${encodeURIComponent(handle)}`,
              { headers: twitterHeaders }
            )
            if (!res.ok) {
              console.log(`Skipping role model @${handle}: last_tweets returned ${res.status}`)
              return
            }
            const data = await res.json()
            const tweets = extractTweets(data)
            for (const tweet of tweets) {
              if (!passesFilters(tweet)) continue
              if (!postsMap.has(tweet.id)) {
                postsMap.set(tweet.id, toFeedPost(tweet))
              }
            }
          } catch (e) {
            console.log(`Skipping role model @${handle}: fetch error — ${e}`)
          }
        })
      )
      if (i + 5 < roleModelHandles.length) {
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }

    // ── Step 3: Sort all posts ─────────────────────────────────────────────

    const sorted = Array.from(postsMap.values())
      .sort((a, b) => new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime())

    // ── Step 4: Paginate ───────────────────────────────────────────────────

    let startIndex = 0
    if (cursor) {
      const cursorIndex = sorted.findIndex(post => post.id === cursor)
      if (cursorIndex === -1) {
        console.log(`Cursor "${cursor}" not found in current dataset — treating as end of feed`)
        return NextResponse.json({
          posts: [],
          has_more: false,
          next_cursor: null,
          total_count: sorted.length,
        })
      }
      startIndex = cursorIndex + 1
    }

    const pagePosts = sorted.slice(startIndex, startIndex + PAGE_SIZE)
    const hasMore = startIndex + PAGE_SIZE < sorted.length
    const nextCursor = hasMore ? pagePosts[pagePosts.length - 1].id : null

    console.log(`Role model feed: returning ${pagePosts.length} of ${sorted.length} total posts, has_more=${hasMore}`)

    // ── Step 5: Return ──────────────────────────────────────────────────

    return NextResponse.json({
      posts: pagePosts,
      has_more: hasMore,
      next_cursor: nextCursor,
      total_count: sorted.length,
    })

  } catch (err) {
    console.error('role-models feed error:', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { error: 'Something went wrong while loading role model posts. Please try again.' },
      { status: 500 }
    )
  }
}
