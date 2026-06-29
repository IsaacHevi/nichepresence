import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

const TWITTER_BASE = 'https://api.twitterapi.io'

const SYSTEM_PROMPT = `You are an expert at identifying personal brand niches on X (formerly Twitter). Analyse the provided tweets and bio and return a JSON object. Return ONLY valid JSON. No explanation, no preamble, no markdown code fences. Required fields: primary_niche (string), sub_niche (string), content_angle (string — one of: Educator, Builder in Public, Contrarian, Curator, Case Study Sharer, Opinion Leader), target_follower_description (string — 1 sentence), voice_traits (array of exactly 3 strings describing their writing style).`

interface SearchTweet {
  text?: string
  full_text?: string
  type?: string
  in_reply_to_user_id?: string | null
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const rawHandle: string = body.x_handle ?? ''

    const handle = rawHandle.replace(/@/g, '').trim()
    if (!handle) {
      return NextResponse.json(
        { error: 'Please enter a valid X handle.' },
        { status: 400 }
      )
    }

    const twitterHeaders = { 'x-api-key': process.env.TWITTER_API_KEY! }

    // Fetch user bio
    const userInfoRes = await fetch(
      `${TWITTER_BASE}/twitter/user/info?userName=${encodeURIComponent(handle)}`,
      { headers: twitterHeaders }
    )
    if (!userInfoRes.ok) {
      return NextResponse.json(
        { error: 'Could not find that X account. Check the handle and try again.' },
        { status: 404 }
      )
    }
    const userInfoData = await userInfoRes.json()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const userObj = (userInfoData?.data?.user as any)
    const bio: string =
      userObj?.legacy?.description ??
      userObj?.description ??
      userInfoData?.user?.description ??
      ''

    // Fetch tweets via advanced_search — /twitter/user/tweets is unreliable on this account
    const query = `from:${handle} -filter:retweets -filter:replies`
    const tweetsRes = await fetch(
      `${TWITTER_BASE}/twitter/tweet/advanced_search?query=${encodeURIComponent(query)}&queryType=Latest`,
      { headers: twitterHeaders }
    )
    if (!tweetsRes.ok) {
      return NextResponse.json(
        { error: 'Could not fetch tweets for that account. Please try again.' },
        { status: 502 }
      )
    }
    const tweetsData = await tweetsRes.json()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const td = tweetsData as any
    const rawTweets: SearchTweet[] =
      td?.data?.tweets ??
      td?.tweets ??
      td?.data?.timeline ??
      td?.timeline ??
      []

    const tweetTexts = rawTweets
      .filter(t => {
        const type = t.type ?? ''
        if (type === 'retweet' || type === 'reply') return false
        if (t.in_reply_to_user_id) return false
        const text = t.text ?? t.full_text ?? ''
        if (text.startsWith('RT @')) return false
        return true
      })
      .slice(0, 50)
      .map(t => t.text ?? t.full_text ?? '')
      .filter(Boolean)

    if (tweetTexts.length === 0 && !bio) {
      return NextResponse.json(
        { error: "This account doesn't have enough public content to analyse. Try a different handle." },
        { status: 422 }
      )
    }

    const userContent = [
      `Bio: ${bio || '(none)'}`,
      '',
      'Recent tweets:',
      ...tweetTexts.map((text, i) => `${i + 1}. ${text}`),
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
        { error: 'Could not analyse profile. Please try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json(nicheProfile)
  } catch (err) {
    console.error('scan-x-profile error:', err)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    )
  }
}
