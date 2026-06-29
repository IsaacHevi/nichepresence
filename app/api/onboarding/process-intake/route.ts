import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

const SYSTEM_PROMPT = `You are an expert at building personal brand profiles for X (formerly Twitter) creators. Based on the onboarding answers provided, return a JSON object describing this creator's niche profile. Return ONLY valid JSON. No explanation, no preamble, no markdown code fences. Required fields: primary_niche (string), sub_niche (string), content_angle (string — one of: Educator, Builder in Public, Contrarian, Curator, Case Study Sharer, Opinion Leader), target_follower_description (string — 1 sentence), voice_traits (array of exactly 3 strings describing their writing style based on their voice selections).`

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    const topics: string[] = Array.isArray(body.topics) ? body.topics : []
    const contentStyles: string[] = Array.isArray(body.content_styles) ? body.content_styles : []
    const targetFollower: string = body.target_follower ?? ''
    const voiceFormal: string = body.voice_formal ?? ''
    const voiceLength: string = body.voice_length ?? ''
    const voiceType: string = body.voice_type ?? ''

    if (topics.length === 0) {
      return NextResponse.json(
        { error: 'Please select at least one topic.' },
        { status: 400 }
      )
    }
    if (contentStyles.length === 0) {
      return NextResponse.json(
        { error: 'Please select at least one content style.' },
        { status: 400 }
      )
    }
    if (!targetFollower.trim()) {
      return NextResponse.json(
        { error: 'Please describe your target follower.' },
        { status: 400 }
      )
    }

    const userContent = [
      `Topics / niches they want to be known for: ${topics.join(', ')}`,
      `Content style(s): ${contentStyles.join(', ')}`,
      `Target follower: ${targetFollower}`,
      `Writing voice — formality: ${voiceFormal}`,
      `Writing voice — length: ${voiceLength}`,
      `Writing voice — type: ${voiceType}`,
    ].join('\n')

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    })

    const rawText =
      message.content[0].type === 'text' ? message.content[0].text : ''

    let nicheProfile: unknown
    try {
      nicheProfile = JSON.parse(rawText)
    } catch {
      console.error('Failed to parse Anthropic response:', rawText)
      return NextResponse.json(
        { error: 'Could not build your profile. Please try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json(nicheProfile)
  } catch (err) {
    console.error('process-intake error:', err)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    )
  }
}
