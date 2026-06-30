import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'
import { NICHE_TAXONOMY } from '@/lib/niche-taxonomy'

const TWITTER_BASE = 'https://api.twitterapi.io'

// ── Types ──────────────────────────────────────────────────────────────────

interface NicheProfile {
  primary_niche: string
  sub_niche: string
  content_angle: string
  target_follower_description: string
  voice_traits: string[]
}

interface DbCandidate {
  x_handle: string
  display_name: string | null
  follower_count: number
  bio: string | null
  profile_image_url: string | null
  sub_niches: string[] | null
}

interface VerifiedCandidate extends DbCandidate {
  follower_count: number
  display_name: string
  bio: string
  profile_image_url: string
}

interface ScoredCandidate {
  x_handle: string
  score: number
  reason: string
}

// ── Route ──────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {

    // ── Step 1: Auth + profile + follower filters ──────────────────────────

    const token = request.headers.get('Authorization')?.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })

    const supabaseAnon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { data: { user }, error: authError } = await supabaseAnon.auth.getUser(token)
    if (authError || !user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })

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

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const twitterHeaders = { 'x-api-key': process.env.TWITTER_API_KEY! }

    // ── Step 2: Match user to taxonomy ────────────────────────────────────

    console.log('Matching niche profile to taxonomy...')

    const taxonomyMsg = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 512,
      system: `You are matching a creator's niche profile to a fixed taxonomy of broad niches and sub-niches. Given the creator's profile and the available taxonomy, return ONLY a valid JSON object with this shape:

{ "broad_niche_keys": string[], "sub_niche_matches": string[] }

broad_niche_keys should contain 1 or 2 keys from the taxonomy (e.g. "tech_saas") that best match the creator. Include 2 only if the creator genuinely spans two broad niches.

sub_niche_matches should contain the exact sub-niche strings from the taxonomy (must match exactly as written in the taxonomy, character for character) that are closest to the creator's actual sub-niche. Include up to 4. If no sub-niche is a strong match, include the closest 1 or 2 anyway — never return an empty array.

No explanation, no preamble, no markdown fences. Only the JSON object.`,
      messages: [{
        role: 'user',
        content: JSON.stringify({ niche_profile: nicheProfile, taxonomy: NICHE_TAXONOMY }),
      }],
    })

    const taxonomyRaw = taxonomyMsg.content[0].type === 'text' ? taxonomyMsg.content[0].text.trim() : '{}'
    let taxonomyMatch: { broad_niche_keys: string[]; sub_niche_matches: string[] }
    try {
      taxonomyMatch = JSON.parse(taxonomyRaw)
    } catch {
      console.error('Failed to parse taxonomy match:', taxonomyRaw)
      return NextResponse.json(
        { error: 'Could not match your niche to our database. Please try again.' },
        { status: 500 }
      )
    }

    const { broad_niche_keys, sub_niche_matches } = taxonomyMatch
    console.log(`Taxonomy match: keys=[${broad_niche_keys.join(', ')}], sub-niches=[${sub_niche_matches.join(', ')}]`)

    // ── Step 3: Query relevant niche tables ───────────────────────────────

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

    const queryNicheTables = async (withSubNicheFilter: boolean): Promise<DbCandidate[]> => {
      const results: DbCandidate[] = []

      for (const nicheKey of broad_niche_keys) {
        const nicheEntry = NICHE_TAXONOMY[nicheKey as keyof typeof NICHE_TAXONOMY]
        if (!nicheEntry) {
          console.log(`Unknown niche key "${nicheKey}" — skipping`)
          continue
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let q = (supabaseAdmin as any)
          .from(nicheEntry.table)
          .select('x_handle, display_name, follower_count, bio, profile_image_url, sub_niches')
          .gte('follower_count', followerMin)
          .lte('follower_count', followerMax)

        if (withSubNicheFilter) {
          q = q.overlaps('sub_niches', sub_niche_matches)
        }

        const { data: rows, error: queryError } = await q
        if (queryError) {
          console.error(`Query error on ${nicheEntry.table}:`, queryError.message)
          continue
        }

        const filtered = (rows ?? []).filter(
          (r: DbCandidate) => !excludedHandles.has(r.x_handle.toLowerCase())
        )
        results.push(...filtered)
      }

      return results
    }

    let rawCandidates = await queryNicheTables(true)
    console.log(`Database query returned ${rawCandidates.length} candidates`)

    if (rawCandidates.length === 0) {
      console.log('Zero results with sub_niche filter — broadening to follower range only...')
      rawCandidates = await queryNicheTables(false)
      console.log(`Broadened search, found ${rawCandidates.length} candidates`)

      if (rawCandidates.length === 0) {
        return NextResponse.json({
          too_few: true,
          error: 'No matching accounts found in our database yet for this niche. Try adding role models manually.',
        })
      }
    }

    // Deduplicate across tables (same handle may appear in multiple niche tables)
    const seen = new Set<string>()
    const dedupedCandidates = rawCandidates.filter(c => {
      const h = c.x_handle.toLowerCase()
      if (seen.has(h)) return false
      seen.add(h)
      return true
    })

    // Cap before verification: sort by proximity to follower range midpoint so the
    // 60 we pick are spread across the range rather than all at one end.
    const VERIFY_CAP = 60
    const rangeMiddle = (followerMin + followerMax) / 2
    const cappedCandidates = dedupedCandidates.length > VERIFY_CAP
      ? [...dedupedCandidates]
          .sort((a, b) =>
            Math.abs(a.follower_count - rangeMiddle) - Math.abs(b.follower_count - rangeMiddle)
          )
          .slice(0, VERIFY_CAP)
      : dedupedCandidates

    // ── Step 4: Verify candidates via TwitterAPI.io ───────────────────────

    console.log(`Verifying ${cappedCandidates.length} of ${dedupedCandidates.length} candidates via TwitterAPI.io...`)

    const verifiedCandidates: VerifiedCandidate[] = []

    for (let i = 0; i < cappedCandidates.length; i += 5) {
      const batch = cappedCandidates.slice(i, i + 5)
      await Promise.all(
        batch.map(async (candidate) => {
          try {
            const res = await fetch(
              `${TWITTER_BASE}/twitter/user/info?userName=${encodeURIComponent(candidate.x_handle)}`,
              { headers: twitterHeaders }
            )
            if (!res.ok) {
              console.log(`Skipping @${candidate.x_handle}: user/info returned ${res.status}`)
              return
            }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const data: any = await res.json()
            // TwitterAPI.io /user/info: user object is at data.data directly
            const u = data?.data ?? null
            if (!u?.userName) {
              console.log(`Skipping @${candidate.x_handle}: account not found or unavailable`)
              return
            }
            verifiedCandidates.push({
              ...candidate,
              display_name: u.name ?? candidate.display_name ?? candidate.x_handle,
              follower_count: Number(u.followers ?? u.followers_count ?? candidate.follower_count),
              bio: u.description ?? candidate.bio ?? '',
              profile_image_url: u.profilePicture ?? candidate.profile_image_url ?? '',
            })
          } catch (e) {
            console.log(`Skipping @${candidate.x_handle}: fetch error — ${e}`)
          }
        })
      )
      if (i + 5 < cappedCandidates.length) {
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }

    console.log(`Verified ${verifiedCandidates.length} of ${dedupedCandidates.length} candidates`)

    if (verifiedCandidates.length === 0) {
      return NextResponse.json({
        too_few: true,
        error: 'Could not verify any matching accounts. Please try again.',
      })
    }

    // ── Step 5: Score with Claude ─────────────────────────────────────────

    console.log(`Scoring ${verifiedCandidates.length} candidates with Claude...`)

    const scoringMsg = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 8192,
      system: `You are scoring X (Twitter) accounts as role models for a creator to engage with through commenting.

THE CREATOR:
- Primary niche: ${primary_niche}
- Sub-niche: ${sub_niche}
- Content angle: ${content_angle}
- Dream follower: ${target_follower_description}

For each account, score 1 to 10 based on how well their content and audience align with this creator's goals. Consider their bio, their tagged sub-niches, and their follower count relative to the creator's stated preferences.

Return ONLY a valid JSON array. No explanation, no markdown fences.
Each object: { "x_handle": string, "score": number (1-10), "reason": string (one sentence, max 15 words) }`,
      messages: [{
        role: 'user',
        content: JSON.stringify(
          verifiedCandidates.map(c => ({
            x_handle: c.x_handle,
            display_name: c.display_name,
            follower_count: c.follower_count,
            bio: c.bio,
            sub_niches: c.sub_niches,
          }))
        ),
      }],
    })

    const scoringRaw = scoringMsg.content[0].type === 'text' ? scoringMsg.content[0].text.trim() : '[]'
    let scoredCandidates: ScoredCandidate[]
    try {
      scoredCandidates = JSON.parse(scoringRaw)
    } catch {
      console.error('Failed to parse Claude scoring response:', scoringRaw)
      return NextResponse.json(
        { error: 'Could not score candidates. Please try again.' },
        { status: 500 }
      )
    }

    console.log(`Claude scored ${scoredCandidates.length} candidates`)

    // ── Step 6: Sort, save top 20, return ────────────────────────────────

    const verifiedMap = new Map(verifiedCandidates.map(c => [c.x_handle.toLowerCase(), c]))

    const top20 = [...scoredCandidates]
      .sort((a, b) => b.score - a.score)
      .slice(0, 20)

    console.log(`Saving top ${top20.length} suggestions to database...`)

    const rowsToInsert = top20.map(({ x_handle, score, reason }) => {
      const info = verifiedMap.get(x_handle.toLowerCase())
      return {
        user_id: user.id,
        x_handle,
        display_name: info?.display_name ?? x_handle,
        follower_count: info?.follower_count ?? 0,
        relevance_score: score,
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
        profile_image_url: verifiedMap.get(row.x_handle.toLowerCase())?.profile_image_url ?? '',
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
