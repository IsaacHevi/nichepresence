import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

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

    const { suggestion_id } = await request.json()
    if (!suggestion_id) {
      return NextResponse.json({ error: 'suggestion_id is required.' }, { status: 400 })
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { count } = await supabaseAdmin
      .from('role_models')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)

    if ((count ?? 0) >= 15) {
      return NextResponse.json(
        { error: 'You have reached the maximum of 15 role models.' },
        { status: 400 }
      )
    }

    const { data: suggestion, error: fetchError } = await supabaseAdmin
      .from('suggested_role_models')
      .select('*')
      .eq('id', suggestion_id)
      .eq('user_id', user.id)
      .single()

    if (fetchError || !suggestion) {
      return NextResponse.json({ error: 'Suggestion not found.' }, { status: 404 })
    }

    const { error: insertError } = await supabaseAdmin.from('role_models').insert({
      user_id: user.id,
      x_handle: suggestion.x_handle,
      display_name: suggestion.display_name,
      follower_count: suggestion.follower_count,
      relevance_score: suggestion.relevance_score,
    })

    if (insertError) {
      console.error('accept insert error:', insertError)
      return NextResponse.json(
        { error: 'Could not accept this account. Please try again.' },
        { status: 500 }
      )
    }

    await supabaseAdmin
      .from('suggested_role_models')
      .update({ status: 'accepted' })
      .eq('id', suggestion_id)

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('accept error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
