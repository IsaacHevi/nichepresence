import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'

const TWITTER_BASE = 'https://api.twitterapi.io'

// ── Types ──────────────────────────────────────────────────────────────────

interface NicheProfile {
  primary_niche: string
  sub_niche: string
  content_angle: string
  target_follower_description: string
  voice_traits: string[]
}

interface RawTweet {
  text?: string
  isReply?: boolean
  likeCount?: number
  replyCount?: number
  retweetCount?: number
  createdAt?: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  author?: Record<string, any>
  type?: string
}

interface CandidateInfo {
  handle: string
  display_name: string
  follower_count: number
  bio: string
  profile_image_url: string
}

interface CandidateMetrics {
  avg_likes: number
  avg_replies: number
  engagement_rate: number
  posts_per_week: number
  reply_to_like_ratio: number
}

interface CandidateWithMetrics extends CandidateInfo {
  metrics: CandidateMetrics
}

interface ScoredCandidate {
  x_handle: string
  composite_score: number
  reason: string
}

// ── Helpers ────────────────────────────────────────────────────────────────

// Extract just enough from a search-result author to identify and dedup the account.
// follower_count here is unreliable — real counts come from /user/info below.
function extractHandleFromTweet(tweet: RawTweet): string | null {
  const userName = tweet.author?.userName ?? tweet.author?.screen_name
  return userName ? String(userName).toLowerCase() : null
}

// Parse a /twitter/user/info response into a verified CandidateInfo with real follower count.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractCandidateInfo(handle: string, data: any): CandidateInfo | null {
  try {
    // TwitterAPI.io /user/info returns { data: { id, name, userName, followers, ... } }
    // The user object IS data.data — there is no data.data.user nesting.
    const u = data?.data ?? null
    if (!u?.userName) return null
    return {
      handle,
      display_name: u.name ?? handle,
      follower_count: Number(u.followers ?? u.followers_count ?? 0),
      bio: u.description ?? '',
      profile_image_url: u.profilePicture ?? u.profile_image_url_https ?? '',
    }
  } catch {
    return null
  }
}

function isOriginalPost(tweet: RawTweet): boolean {
  if (tweet.isReply) return false
  if (tweet.type === 'retweet') return false
  if ((tweet.retweetCount ?? 0) > 0 && (tweet.text ?? '').startsWith('RT')) return false
  return true
}

function getLikeCount(tweet: RawTweet): number {
  return tweet.likeCount ?? 0
}

function getReplyCount(tweet: RawTweet): number {
  return tweet.replyCount ?? 0
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractRawTweets(data: any): RawTweet[] {
  return (
    data?.data?.tweets ??
    data?.tweets ??
    data?.data?.timeline ??
    data?.timeline ??
    []
  )
}

function calculateMetrics(tweets: RawTweet[], followerCount: number): CandidateMetrics {
  const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
  const originals = tweets.filter(isOriginalPost)

  const recentOriginals = originals.filter(t => {
    const ts = t.createdAt ? new Date(t.createdAt).getTime() : 0
    return ts > oneWeekAgo
  })

  const totalLikes = originals.reduce((sum, t) => sum + getLikeCount(t), 0)
  const totalReplies = originals.reduce((sum, t) => sum + getReplyCount(t), 0)
  const avg_likes = originals.length > 0 ? totalLikes / originals.length : 0
  const avg_replies = originals.length > 0 ? totalReplies / originals.length : 0
  const engagement_rate =
    followerCount > 0
      ? Number(((avg_likes + avg_replies) / followerCount * 100).toFixed(2))
      : 0
  const reply_to_like_ratio = avg_likes > 0 ? avg_replies / avg_likes : 0

  return {
    avg_likes,
    avg_replies,
    engagement_rate,
    posts_per_week: recentOriginals.length,
    reply_to_like_ratio,
  }
}

function frequencyScore(postsPerWeek: number): number {
  if (postsPerWeek >= 7) return 10
  if (postsPerWeek === 6) return 8
  if (postsPerWeek === 5) return 7
  if (postsPerWeek === 4) return 6
  return 4 // 1-3 posts
}

// ── Route ──────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    // ── Auth + profile + filter values ──────────────────────────────────────
    const authHeader = request.headers.get('Authorization')
    const token = authHeader?.replace('Bearer ', '').trim()

    if (!token) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    const supabaseAnon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { data: { user }, error: authError } = await supabaseAnon.auth.getUser(token)

    if (authError || !user) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: profileRow } = await supabaseAdmin
      .from('profiles')
      .select('niche_profile, follower_filter_min, follower_filter_max')
      .eq('id', user.id)
      .single() as { data: any }

    const nicheProfile = profileRow?.niche_profile as NicheProfile | null
    if (!nicheProfile) {
      return NextResponse.json(
        { error: 'No niche profile found. Please complete onboarding first.' },
        { status: 400 }
      )
    }

    const { primary_niche, sub_niche, content_angle, target_follower_description } = nicheProfile

    let followerMin: number = profileRow?.follower_filter_min ?? 1000
    let followerMax: number = profileRow?.follower_filter_max ?? 500000
    try {
      const body = await request.json()
      const bMin = body?.follower_min ?? body?.follower_filter_min
      const bMax = body?.follower_max ?? body?.follower_filter_max
      if (typeof bMin === 'number') followerMin = bMin
      if (typeof bMax === 'number') followerMax = bMax
      if (typeof bMin === 'number' || typeof bMax === 'number') {
        await supabaseAdmin
          .from('profiles')
          .update({ follower_filter_min: followerMin, follower_filter_max: followerMax })
          .eq('id', user.id)
      }
    } catch {
      // No body — use profile/default values
    }

    const twitterHeaders = { 'x-api-key': process.env.TWITTER_API_KEY! }
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    // ── Step 0: Ask Claude for the 2 best hashtags for this niche ───────────
    let hashtagQueries: string[] = []
    try {
      const hashtagMsg = await anthropic.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 100,
        messages: [{
          role: 'user',
          content: `Given this creator profile, return the 2 most commonly used and relevant X (Twitter) hashtags for their niche. Return ONLY a JSON array of 2 strings, each string is just the hashtag with the # symbol. No explanation, no markdown. Example: ["#buildinpublic", "#indiehacker"]\n\nProfile: ${JSON.stringify(nicheProfile)}`,
        }],
      })
      const hashtagText = hashtagMsg.content[0].type === 'text' ? hashtagMsg.content[0].text.trim() : '[]'
      const hashtags: string[] = JSON.parse(hashtagText)
      if (Array.isArray(hashtags) && hashtags.length >= 2) {
        hashtagQueries = [
          `${hashtags[0]} lang:en -is:retweet`,
          `${hashtags[1]} lang:en -is:retweet`,
        ]
        console.log(`Hashtag queries: ${hashtagQueries.join(' | ')}`)
      }
    } catch {
      // Hashtag generation failed — proceed with 5 keyword queries only
    }

    // ── Step 1: Run searches, extract unique handles from tweet authors ──────
    const nicheKeyword = primary_niche.split(/[/,]/)[0].trim()
    const contentKeyword = content_angle.toLowerCase()
    const targetKeyword = target_follower_description
      .split(/\s+/)
      .filter(w => w.length > 3)
      .slice(0, 3)
      .join(' ')
    const subKeyword = sub_niche.split(/[/,\s]/)[0].trim()

    const searchQueries = [
      `${nicheKeyword} lang:en -is:retweet`,
      `${sub_niche} lang:en -is:retweet`,
      `${contentKeyword} lang:en -is:retweet`,
      `${nicheKeyword} OR ${subKeyword} lang:en -is:retweet`,
      `${targetKeyword} lang:en -is:retweet`,
      ...hashtagQueries,
    ]

    const candidateHandles = new Set<string>()

    await Promise.all(
      searchQueries.map(async q => {
        try {
          // Page 1
          const res1 = await fetch(
            `${TWITTER_BASE}/twitter/tweet/advanced_search?query=${encodeURIComponent(q)}&queryType=Latest`,
            { headers: twitterHeaders }
          )
          if (!res1.ok) return
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const page1: any = await res1.json()
          for (const tweet of extractRawTweets(page1)) {
            const handle = extractHandleFromTweet(tweet)
            if (handle) candidateHandles.add(handle)
          }

          // Page 2 — only if a cursor is present and has_next_page is not false
          const cursor = page1?.data?.next_cursor ?? page1?.next_cursor ?? null
          const hasNext = page1?.data?.has_next_page ?? page1?.has_next_page
          if (cursor && hasNext !== false) {
            const res2 = await fetch(
              `${TWITTER_BASE}/twitter/tweet/advanced_search?query=${encodeURIComponent(q)}&queryType=Latest&cursor=${encodeURIComponent(cursor)}`,
              { headers: twitterHeaders }
            )
            if (res2.ok) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const page2: any = await res2.json()
              for (const tweet of extractRawTweets(page2)) {
                const handle = extractHandleFromTweet(tweet)
                if (handle) candidateHandles.add(handle)
              }
            }
          }
        } catch {
          // Skip failed queries
        }
      })
    )

    console.log(`Search complete: ${candidateHandles.size} unique authors found across all pages`)

    if (candidateHandles.size === 0) {
      return NextResponse.json(
        { error: 'Could not find candidate accounts for your niche. Try again later.' },
        { status: 404 }
      )
    }

    // ── Step 2: Remove already-added accounts ───────────────────────────────
    const [{ data: existingRoleModels }, { data: existingSuggestions }] = await Promise.all([
      supabaseAdmin.from('role_models').select('x_handle').eq('user_id', user.id),
      supabaseAdmin
        .from('suggested_role_models')
        .select('x_handle')
        .eq('user_id', user.id)
        .in('status', ['pending', 'accepted']),
    ])

    const excludedHandles = new Set([
      ...(existingRoleModels ?? []).map((r: { x_handle: string }) => r.x_handle.toLowerCase()),
      ...(existingSuggestions ?? []).map((r: { x_handle: string }) => r.x_handle.toLowerCase()),
    ])

    const dedupedHandles = Array.from(candidateHandles)
      .filter(h => !excludedHandles.has(h))

    console.log(`After dedup filter: ${dedupedHandles.length} remaining`)

    // ── Step 3: Fetch /user/info in batches of 5 (avoids rate limiting) ────────
    const verifiedMap = new Map<string, CandidateInfo>()
    let firstResponseLogged = false

    for (let i = 0; i < dedupedHandles.length; i += 5) {
      const batch = dedupedHandles.slice(i, i + 5)
      await Promise.all(
        batch.map(async (handle) => {
          try {
            const res = await fetch(
              `${TWITTER_BASE}/twitter/user/info?userName=${encodeURIComponent(handle)}`,
              { headers: twitterHeaders }
            )
            if (!res.ok) {
              console.log(`user/info HTTP ${res.status} for @${handle}`)
              return
            }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const data: any = await res.json()

            // Log the raw shape of the first response so we can verify field names
            if (!firstResponseLogged) {
              firstResponseLogged = true
              console.log('user/info sample response:', JSON.stringify(data).slice(0, 600))
            }

            if (data?.data?.unavailable) return
            const info = extractCandidateInfo(handle, data)
            if (info) verifiedMap.set(handle, info)
          } catch (e) {
            console.log(`user/info error for @${handle}:`, e)
          }
        })
      )
      if (i + 5 < dedupedHandles.length) {
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }

    console.log(`User info fetched: ${verifiedMap.size} of ${dedupedHandles.length}`)

    // ── Step 4: Apply follower filter with verified data ─────────────────────
    const afterFollowerFilter = Array.from(verifiedMap.values()).filter(
      c => c.follower_count >= followerMin && c.follower_count <= followerMax
    )
    console.log(`After follower filter: ${afterFollowerFilter.length} remaining`)

    if (afterFollowerFilter.length < 1) {
      return NextResponse.json({
        too_few: true,
        error:
          'We could not find enough accounts matching your filters. Try widening your follower count range.',
      })
    }

    // ── Step 5: Fetch recent tweets for up to 15 survivors ──────────────────
    const rangeMiddle = (followerMin + followerMax) / 2
    const toFetch = afterFollowerFilter.length > 15
      ? [...afterFollowerFilter]
          .sort((a, b) =>
            Math.abs(a.follower_count - rangeMiddle) - Math.abs(b.follower_count - rangeMiddle)
          )
          .slice(0, 15)
      : afterFollowerFilter

    console.log(`Fetching recent tweets for ${toFetch.length} candidates`)

    const tweetMap = new Map<string, RawTweet[]>()
    await Promise.all(
      toFetch.map(async (candidate) => {
        try {
          const query = `from:${candidate.handle} -filter:retweets -filter:replies`
          const res = await fetch(
            `${TWITTER_BASE}/twitter/tweet/advanced_search?query=${encodeURIComponent(query)}&queryType=Latest`,
            { headers: twitterHeaders }
          )
          if (!res.ok) return
          const data = await res.json()
          tweetMap.set(candidate.handle, extractRawTweets(data).slice(0, 20))
        } catch {
          // Treated as inactive below
        }
      })
    )

    // ── Step 6: Activity filter — drop accounts with 0 posts in last 7 days ─
    const candidatesWithMetrics: CandidateWithMetrics[] = toFetch
      .map(c => ({
        ...c,
        metrics: calculateMetrics(tweetMap.get(c.handle) ?? [], c.follower_count),
      }))
      .filter(c => c.metrics.posts_per_week > 0)

    console.log(`After activity filter: ${candidatesWithMetrics.length} remaining`)

    if (candidatesWithMetrics.length < 1) {
      return NextResponse.json({
        too_few: true,
        error:
          'We could not find enough active accounts matching your filters. Try widening your follower count range.',
      })
    }

    // ── Step 7: Score with Claude ────────────────────────────────────────────
    console.log(`Sending ${candidatesWithMetrics.length} candidates to Claude`)

    const systemPrompt = `You are selecting role model accounts for an X (Twitter) creator to engage with through commenting.

THE CREATOR:
- Primary niche: ${primary_niche}
- Sub-niche: ${sub_niche}
- Content angle: ${content_angle}
- Dream follower: ${target_follower_description}

IMPORTANT: Be inclusive, not exclusive. An account does not need to be in the exact same niche — it just needs to attract a similar type of person or exist in an adjacent space where the creator's dream followers would also hang out. A SaaS founder should see not just other SaaS accounts but also app entrepreneurs, startup coaches, productivity builders, developer advocates, and anyone else whose audience overlaps with ambitious builders.

For each account, score it 1 to 10:
- 8 to 10: Strong match — same or adjacent space, audience very likely to overlap
- 5 to 7: Decent match — different angle but similar audience type
- 1 to 4: Weak match — too far removed, audience unlikely to care about the creator

Keep ALL accounts with a score of 4 or above. Only exclude genuinely irrelevant accounts.

Return ONLY a valid JSON array. No explanation, no preamble, no markdown fences.
Each object: { "x_handle": string, "composite_score": number (1-10), "reason": string (one sentence, max 15 words) }`

    const accountList = candidatesWithMetrics.map(c => ({
      x_handle: c.handle,
      display_name: c.display_name,
      follower_count: c.follower_count,
      bio: c.bio,
      avg_likes: c.metrics.avg_likes,
      avg_replies: c.metrics.avg_replies,
      engagement_rate: c.metrics.engagement_rate,
      posts_per_week: c.metrics.posts_per_week,
      reply_to_like_ratio: Number(c.metrics.reply_to_like_ratio.toFixed(3)),
    }))

    const scoreMsg = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: systemPrompt,
      messages: [{ role: 'user', content: JSON.stringify(accountList) }],
    })

    const rawText = scoreMsg.content[0].type === 'text' ? scoreMsg.content[0].text : ''
    let scoredCandidates: ScoredCandidate[]
    try {
      scoredCandidates = JSON.parse(rawText)
    } catch {
      console.error('Failed to parse Claude scoring response:', rawText)
      return NextResponse.json(
        { error: 'Could not score candidates. Please try again.' },
        { status: 500 }
      )
    }

    const aboveThreshold = scoredCandidates.filter(c => c.composite_score >= 4)
    console.log(`After Claude scoring: ${aboveThreshold.length} above threshold`)

    // ── Step 8: Rank by combined score, select top 12, save ─────────────────
    const infoLookup = new Map(candidatesWithMetrics.map(c => [c.handle, c]))

    const topSuggestions = aboveThreshold
      .map(c => {
        const info = infoLookup.get(c.x_handle.toLowerCase())
        const postsPerWeek = info?.metrics.posts_per_week ?? 1
        const freqScore = frequencyScore(postsPerWeek)
        const finalRanking = (c.composite_score * 0.7) + (freqScore * 0.3)
        return { ...c, postsPerWeek, finalRanking }
      })
      .sort((a, b) => b.finalRanking - a.finalRanking)
      .slice(0, 20)

    if (topSuggestions.length === 0) {
      return NextResponse.json({
        too_few: true,
        error:
          'We could not find enough accounts matching your filters. Try widening your follower count range.',
      })
    }

    const rowsToInsert = topSuggestions.map(({ x_handle, composite_score, reason, postsPerWeek }) => {
      const info = infoLookup.get(x_handle.toLowerCase())
      return {
        user_id: user.id,
        x_handle,
        display_name: info?.display_name ?? x_handle,
        follower_count: info?.follower_count ?? 0,
        relevance_score: composite_score,
        posts_per_week: postsPerWeek,
        reason,
        status: 'pending' as const,
      }
    })

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('suggested_role_models')
      .insert(rowsToInsert)
      .select()

    if (insertError) {
      console.error('Failed to save suggestions:', insertError)
      return NextResponse.json(
        { error: 'Could not save suggestions. Please try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      suggestions: (inserted ?? []).map(row => ({
        ...row,
        profile_image_url: infoLookup.get(row.x_handle.toLowerCase())?.profile_image_url ?? '',
        metrics: infoLookup.get(row.x_handle.toLowerCase())?.metrics,
      })),
    })
  } catch (err) {
    console.error('discover error:', err)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    )
  }
}
