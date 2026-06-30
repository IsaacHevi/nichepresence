import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'
import { NICHE_TAXONOMY } from '@/lib/niche-taxonomy'

export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('Authorization')?.replace('Bearer ', '').trim()
    if (!token) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })

    const supabaseAnon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { data: { user }, error: authError } = await supabaseAnon.auth.getUser(token)
    if (authError || !user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })

    const body = await request.json()
    const nicheProfile = body?.niche_profile
    if (!nicheProfile) {
      return NextResponse.json({ error: 'niche_profile is required.' }, { status: 400 })
    }

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    const msg = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 512,
      system: `You are matching a creator's niche profile to a fixed taxonomy of broad niches and sub-niches. Given the creator's profile and the available taxonomy, return ONLY a valid JSON object with this shape:

{ "broad_niche_keys": string[], "sub_niche_matches": string[] }

broad_niche_keys should contain 1 or 2 keys from the taxonomy (e.g. "tech_saas") that best match the creator. Include 2 only if the creator genuinely spans two broad niches.

sub_niche_matches should contain the exact sub-niche strings from the taxonomy (must match exactly as written in the taxonomy, character for character) that are closest to the creator's actual sub-niche. Include up to 4. If no sub-niche is a strong match, include the closest 1 or 2 anyway — never return an empty array.

No explanation, no preamble, no markdown fences. Only the JSON object.`,
      messages: [{
        role: 'user',
        content: JSON.stringify({
          niche_profile: nicheProfile,
          taxonomy: NICHE_TAXONOMY,
        }),
      }],
    })

    const rawText = msg.content[0].type === 'text' ? msg.content[0].text.trim() : ''

    let result: { broad_niche_keys: string[]; sub_niche_matches: string[] }
    try {
      result = JSON.parse(rawText)
    } catch {
      console.error('Failed to parse taxonomy match response:', rawText)
      return NextResponse.json(
        { error: 'Could not parse taxonomy match. Please try again.' },
        { status: 500 }
      )
    }

    if (!Array.isArray(result.broad_niche_keys) || !Array.isArray(result.sub_niche_matches)) {
      return NextResponse.json(
        { error: 'Unexpected response shape from taxonomy match.' },
        { status: 500 }
      )
    }

    return NextResponse.json(result)
  } catch (err) {
    console.error('match-taxonomy error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
