import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import Anthropic from '@anthropic-ai/sdk'

// ── Types ──────────────────────────────────────────────────────────────────

interface NicheProfile {
  primary_niche: string
  sub_niche: string
  content_angle: string
  target_follower_description: string
  voice_traits: string[]
}

interface GeneratedComments {
  insight: string
  experience: string
  contrast: string
}

// ── Helpers ────────────────────────────────────────────────────────────────

// Fallback in case the model breaks the "no em dashes" rule — replace with a
// comma so the sentence still reads naturally, then tidy up any double spaces.
function stripEmDashes(text: string): string {
  return text.replace(/\s*—\s*/g, ', ').replace(/ {2,}/g, ' ').trim()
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

    const { post_id, post_content, post_author_handle } = await request.json()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('niche_profile')
      .eq('id', user.id)
      .single() as { data: any }

    const nicheProfile = profileRow?.niche_profile as NicheProfile | null
    if (!nicheProfile) {
      return NextResponse.json(
        { error: 'Complete onboarding before generating comments.' },
        { status: 400 }
      )
    }

    // ── Step 2: Check if comments already exist ────────────────────────────

    const { data: existing } = await supabase
      .from('generated_comments')
      .select('*')
      .eq('user_id', user.id)
      .eq('post_id', post_id)
      .single()

    if (existing) {
      return NextResponse.json({ cached: true, ...existing })
    }

    // ── Step 3: Build the voice description from the niche profile ────────

    const { primary_niche, sub_niche, content_angle, target_follower_description, voice_traits } = nicheProfile
    const voiceTraitsText = (voice_traits ?? []).join(', ')

    // ── Step 4: Call the Anthropic API ─────────────────────────────────────

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    const commentMsg = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: `You are ghostwriting X (Twitter) comments for a specific creator. Your entire job is to make the comment sound like it came from a real human being who has genuine thoughts about this topic — not from an AI, not from a content template, not from someone trying to grow their account.

WHO THIS PERSON IS:
Niche: ${primary_niche} / ${sub_niche}
Content angle: ${content_angle}
Voice traits: ${voiceTraitsText}
Their audience: ${target_follower_description}

THE POST THEY ARE REPLYING TO:
Author: @${post_author_handle}
Post: ${post_content}

GENERATE EXACTLY 3 COMMENTS. Each one takes a different angle:

INSIGHT
Add something the original post did not say. A specific idea, a counterintuitive angle, a concrete data point, or a nuance that makes the reader think differently. This must be genuinely original — not a restatement of what the post said. The best insight comments make the original author want to reply.

EXPERIENCE
Share a personal angle that relates to this post. A result you saw, a mistake you made, something you tried. It can validate what the post says or complicate it — but it must feel lived-in, not theoretical. Start from a specific moment or outcome, not a general observation.

CONTRAST
Respectfully push back on one assumption in the post. Not to argue — to deepen the conversation. The tone is intellectually curious, not combative. You are not saying the author is wrong. You are saying there is another way to look at it. The best contrast comments make other readers stop and think.

RULES THAT CANNOT BE BROKEN:
- Never open with a compliment. Not "Great post", not "Love this", not "So true", not "Exactly", not "100%", not "This is gold", not any variation of agreement or praise as an opener.
- Never use em dashes (—) anywhere.
- Never use bullet points inside a comment.
- Never sound like a LinkedIn post. No "In today's world", no "As someone who", no "This resonates deeply".
- Never use the word "boundaries", "journey", "dive deep", "unpack", "leverage", "actionable", "game-changer", "narrative", or "space" in the context of an industry.
- Write like a sharp person texting a thoughtful reply — not like someone drafting an essay.
- Maximum 2 sentences for INSIGHT and CONTRAST.
- Maximum 3 sentences for EXPERIENCE.
- Reference something specific from the post — a word, a claim, a number. Show you actually read it.
- If you can include a concrete detail — a number, a name, a specific outcome — do it.
- The three comments must sound like they come from the same person but take genuinely different angles. Do not write three versions of the same thought.

Return ONLY a valid JSON object. No explanation, no preamble, no markdown code fences.
Format: { "insight": "string", "experience": "string", "contrast": "string" }`,
      messages: [{
        role: 'user',
        content: 'Generate the 3 comments now.',
      }],
    })

    // ── Step 5: Parse the response ──────────────────────────────────────────

    const commentRaw = commentMsg.content[0].type === 'text' ? commentMsg.content[0].text.trim() : '{}'
    let comments: GeneratedComments
    try {
      comments = JSON.parse(commentRaw)
    } catch {
      console.error('Failed to parse comment generation response:', commentRaw)
      return NextResponse.json(
        { error: 'Comment generation failed. Please try again.' },
        { status: 500 }
      )
    }

    comments = {
      insight: stripEmDashes(comments.insight),
      experience: stripEmDashes(comments.experience),
      contrast: stripEmDashes(comments.contrast),
    }

    // ── Step 6: Save to Supabase ────────────────────────────────────────────

    const { data: inserted, error: insertError } = await supabase
      .from('generated_comments')
      .insert({
        user_id: user.id,
        post_id,
        post_content,
        post_author_handle,
        comment_insight: comments.insight,
        comment_experience: comments.experience,
        comment_contrast: comments.contrast,
      })
      .select()
      .single()

    if (insertError?.code === '23505') {
      // Unique constraint hit — a concurrent request for the same post already won
      // the insert (e.g. two tabs, or a rapid close/reopen). Return that row instead
      // of erroring or creating a duplicate.
      const { data: raceWinner } = await supabase
        .from('generated_comments')
        .select('*')
        .eq('user_id', user.id)
        .eq('post_id', post_id)
        .single()

      if (raceWinner) {
        return NextResponse.json({ cached: true, ...raceWinner })
      }
    }

    if (insertError || !inserted) {
      console.error('Failed to save generated comments:', insertError)
      return NextResponse.json(
        { error: 'Comment generation failed. Please try again.' },
        { status: 500 }
      )
    }

    // ── Step 7: Return ──────────────────────────────────────────────────

    return NextResponse.json({
      cached: false,
      id: inserted.id,
      comment_insight: inserted.comment_insight,
      comment_experience: inserted.comment_experience,
      comment_contrast: inserted.comment_contrast,
      insight_edited: inserted.insight_edited,
      experience_edited: inserted.experience_edited,
      contrast_edited: inserted.contrast_edited,
      insight_rating: inserted.insight_rating,
      experience_rating: inserted.experience_rating,
      contrast_rating: inserted.contrast_rating,
    })

  } catch (err) {
    console.error('comment generation error:', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    )
  }
}
