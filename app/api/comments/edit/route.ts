import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

type CommentType = 'insight' | 'experience' | 'contrast'
const VALID_TYPES: CommentType[] = ['insight', 'experience', 'contrast']

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    const { comment_id, comment_type, edited_text } = await request.json()

    if (!comment_id || !VALID_TYPES.includes(comment_type) || typeof edited_text !== 'string') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    }

    const { data: existing, error: fetchError } = await supabase
      .from('generated_comments')
      .select('user_id')
      .eq('id', comment_id)
      .single()

    if (fetchError || !existing) {
      return NextResponse.json({ error: 'Comment not found.' }, { status: 404 })
    }

    if (existing.user_id !== user.id) {
      return NextResponse.json({ error: 'Not authorized to modify this comment.' }, { status: 403 })
    }

    const { error: updateError } = await supabase
      .from('generated_comments')
      .update({ [`${comment_type}_edited`]: edited_text })
      .eq('id', comment_id)
      .eq('user_id', user.id)

    if (updateError) {
      console.error('edit update error:', updateError)
      return NextResponse.json({ error: 'Could not save edit. Please try again.' }, { status: 500 })
    }

    return NextResponse.json({ success: true })

  } catch (err) {
    console.error('comment edit error:', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
