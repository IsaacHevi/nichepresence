import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'
import { NICHE_TAXONOMY } from '@/lib/niche-taxonomy'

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
  profile_image_url: string | null
  sub_niches: string[] | null
}

interface TaxonomyMatch {
  broad_niche_keys: string[]
  sub_niche_matches: string[]
}

// ── Route ──────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {

    // ── Step 1: Get user context ─────────────────────────────────────────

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

    let followerMin: number = profileRow?.follower_filter_min ?? 5000
    let followerMax: number = profileRow?.follower_filter_max ?? 20000
    try {
      const body = await request.json()
      if (typeof body?.follower_min === 'number') followerMin = body.follower_min
      if (typeof body?.follower_max === 'number') followerMax = body.follower_max
    } catch {
      // No body — use profile/default values
    }

    // ── Step 2: Match user to taxonomy ────────────────────────────────────

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    const taxonomyMsg = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 512,
      system: `You are matching a creator's niche profile to a fixed taxonomy. Given the profile and taxonomy below, return ONLY a valid JSON object with no explanation, no preamble, no markdown fences:
{ "broad_niche_keys": string[], "sub_niche_matches": string[] }
broad_niche_keys: 1 or 2 keys from the taxonomy (e.g. "tech_saas") that best match this creator. Include 2 only if the creator genuinely spans two broad niches.
sub_niche_matches: up to 4 exact sub-niche strings from the taxonomy, matched character for character as written in the taxonomy. If no strong match exists, return the closest 1 or 2. Never return an empty array.`,
      messages: [{
        role: 'user',
        content: JSON.stringify({ niche_profile: nicheProfile, taxonomy: NICHE_TAXONOMY }),
      }],
    })

    const taxonomyRaw = taxonomyMsg.content[0].type === 'text' ? taxonomyMsg.content[0].text.trim() : '{}'
    let taxonomyMatch: TaxonomyMatch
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
    console.log(`Taxonomy match: broad_niche_keys=${JSON.stringify(broad_niche_keys)} sub_niche_matches=${JSON.stringify(sub_niche_matches)}`)

    // ── Step 3: Query the database ─────────────────────────────────────────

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
          .select('x_handle, display_name, follower_count, profile_image_url, sub_niches')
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

        const filtered = ((rows ?? []) as DbCandidate[]).filter(
          (r) => !excludedHandles.has(r.x_handle.toLowerCase())
        )
        results.push(...filtered)
      }

      return results
    }

    let candidates = await queryNicheTables(true)
    console.log(`Database query returned ${candidates.length} candidates`)

    // ── Step 4: Broaden if needed ──────────────────────────────────────────

    if (candidates.length < 5) {
      candidates = await queryNicheTables(false)
      console.log(`After broadened query: ${candidates.length} candidates`)

      if (candidates.length < 5) {
        return NextResponse.json({
          too_few: true,
          message: "We don't have enough accounts in our database for your niche yet. Try adding role models manually — we're constantly expanding our database.",
        })
      }
    }

    // Deduplicate across tables (same handle may appear in multiple niche tables)
    const seen = new Set<string>()
    const dedupedCandidates = candidates.filter(c => {
      const h = c.x_handle.toLowerCase()
      if (seen.has(h)) return false
      seen.add(h)
      return true
    })

    // ── Step 5: Randomise and cap ────────────────────────────────────────────

    const shuffled = [...dedupedCandidates]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    const selected = shuffled.slice(0, 15)

    // ── Step 6: Save and return ───────────────────────────────────────────

    const rowsToInsert = selected.map(c => ({
      user_id: user.id,
      x_handle: c.x_handle,
      display_name: c.display_name,
      follower_count: c.follower_count,
      profile_image_url: c.profile_image_url,
      sub_niches: c.sub_niches,
      relevance_score: null,
      reason: null,
      status: 'pending' as const,
    }))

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

    console.log(`Returning ${(inserted ?? []).length} suggestions`)

    return NextResponse.json({ suggestions: inserted ?? [] })

  } catch (err) {
    console.error('discover error:', err)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    )
  }
}
