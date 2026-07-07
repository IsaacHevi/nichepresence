import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import Anthropic from '@anthropic-ai/sdk'

const TWITTER_BASE = 'https://api.twitterapi.io'
const FEED_SIZE = 30
const ONE_DAY_MS = 24 * 60 * 60 * 1000
const MAX_KEYWORD_PAGES = 2
const KEYWORD_MIN_FOLLOWERS = 500

// ── Types ──────────────────────────────────────────────────────────────────

interface NicheProfile {
  primary_niche: string
  sub_niche: string
  content_angle: string
  target_follower_description: string
  voice_traits: string[]
}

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
  source: 'role_model' | 'keyword'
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

function passesCommonFilters(tweet: RawTweet): boolean {
  if (tweet.isReply) return false
  if ((tweet.text ?? '').startsWith('RT ')) return false
  if (!isWithinLast24Hours(tweet.createdAt)) return false
  return true
}

function toFeedPost(tweet: RawTweet, source: FeedPost['source']): FeedPost {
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
    source,
  }
}

// ── Route ──────────────────────────────────────────────────────────────────

export async function POST() {
  try {

    // ── Step 1: Get user context ─────────────────────────────────────────

    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    const [{ data: profileRow }, { data: roleModelRows }] = await Promise.all([
      supabase.from('profiles').select('niche_profile').eq('id', user.id).single(),
      supabase.from('role_models').select('x_handle').eq('user_id', user.id),
    ])

    const nicheProfile = (profileRow as { niche_profile: NicheProfile | null } | null)?.niche_profile ?? null
    const roleModelHandles = (roleModelRows ?? []).map((r: { x_handle: string }) => r.x_handle)
    const roleModelHandleSet = new Set(roleModelHandles.map(h => h.toLowerCase()))

    const twitterHeaders = { 'x-api-key': process.env.TWITTER_API_KEY! }

    // ── Step 2: Fetch role model posts ────────────────────────────────────

    const roleModelPostsMap = new Map<string, FeedPost>()

    if (roleModelHandles.length > 0) {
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
                if (!passesCommonFilters(tweet)) continue
                if (!roleModelPostsMap.has(tweet.id)) {
                  roleModelPostsMap.set(tweet.id, toFeedPost(tweet, 'role_model'))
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
    }

    const roleModelPosts = Array.from(roleModelPostsMap.values())
    console.log(`Role model posts found: ${roleModelPosts.length}`)

    // ── Step 3 & 4: Generate keywords with Claude if needed ────────────────

    let keywordPosts: FeedPost[] = []

    if (roleModelPosts.length < FEED_SIZE) {
      if (!nicheProfile) {
        console.log('No niche profile found — skipping keyword search')
      } else {
        const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

        const keywordMsg = await anthropic.messages.create({
          model: 'claude-sonnet-4-6',
          max_tokens: 256,
          system: `You are generating X (Twitter) search queries for a creator's post feed. Based on their niche profile, return the 5 best search queries that will find relevant, high-quality posts they would want to comment on.

Keep each query SHORT and BROAD — no more than 2 keywords before the lang:en -is:retweet suffix. X search treats separate words as AND, so longer queries drastically shrink the pool of matching recent posts. Prioritize volume: a broad 1-2 word query that returns lots of relevant posts beats a precise 4-5 word query that returns almost none. Vary the 5 queries so they cover different angles of the niche rather than near-duplicates of each other.

Return ONLY a valid JSON array of 5 strings. Each string is a complete search query ready to be passed to the Twitter search API. Use simple keywords, no quoted phrases, no operators except lang:en -is:retweet. No explanation, no markdown fences.

Example output for a SaaS/Indie Hacking profile:
["indie hacker lang:en -is:retweet", "bootstrapped founder lang:en -is:retweet", "saas founder lang:en -is:retweet", "solo founder lang:en -is:retweet", "no code lang:en -is:retweet"]`,
          messages: [{
            role: 'user',
            content: JSON.stringify({ niche_profile: nicheProfile }),
          }],
        })

        const keywordRaw = keywordMsg.content[0].type === 'text' ? keywordMsg.content[0].text.trim() : '[]'
        let queries: string[] = []
        try {
          queries = JSON.parse(keywordRaw)
        } catch {
          console.error('Failed to parse keyword queries:', keywordRaw)
        }

        // ── Step 5: Fetch keyword posts (up to 2 pages per query) ──────────

        const keywordPostsMap = new Map<string, FeedPost>()

        queryLoop:
        for (const query of queries) {
          let cursor: string | undefined

          for (let page = 0; page < MAX_KEYWORD_PAGES; page++) {
            if (roleModelPosts.length + keywordPostsMap.size >= FEED_SIZE) break queryLoop

            try {
              const url = new URL(`${TWITTER_BASE}/twitter/tweet/advanced_search`)
              url.searchParams.set('query', query)
              url.searchParams.set('queryType', 'Latest')
              if (cursor) url.searchParams.set('cursor', cursor)

              const res = await fetch(url.toString(), { headers: twitterHeaders })
              if (!res.ok) {
                console.log(`Skipping query "${query}" page ${page + 1}: advanced_search returned ${res.status}`)
                break
              }
              const data = await res.json()
              const tweets = extractTweets(data)
              for (const tweet of tweets) {
                if (!passesCommonFilters(tweet)) continue
                if ((tweet.author?.followers ?? 0) < KEYWORD_MIN_FOLLOWERS) continue
                const authorHandle = tweet.author?.userName?.toLowerCase() ?? ''
                if (roleModelHandleSet.has(authorHandle)) continue
                if (roleModelPostsMap.has(tweet.id)) continue
                if (!keywordPostsMap.has(tweet.id)) {
                  keywordPostsMap.set(tweet.id, toFeedPost(tweet, 'keyword'))
                }
              }

              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const pageInfo = data as any
              if (!pageInfo?.has_next_page || !pageInfo?.next_cursor) break
              cursor = pageInfo.next_cursor
            } catch (e) {
              console.log(`Skipping query "${query}" page ${page + 1}: fetch error — ${e}`)
              break
            }
          }
        }

        keywordPosts = Array.from(keywordPostsMap.values())
      }
    }

    console.log(`Keyword posts found: ${keywordPosts.length}`)

    // ── Step 6: Combine and sort ───────────────────────────────────────────

    const combined = [...roleModelPosts, ...keywordPosts]
      .sort((a, b) => new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime())
      .slice(0, FEED_SIZE)

    // ── Step 7: Return ──────────────────────────────────────────────────

    return NextResponse.json({ posts: combined })

  } catch (err) {
    console.error('feed refresh error:', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { error: 'Something went wrong while refreshing your feed. Please try again.' },
      { status: 500 }
    )
  }
}
