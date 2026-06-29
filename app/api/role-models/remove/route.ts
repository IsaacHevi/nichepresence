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

    const { role_model_id } = await request.json()
    if (!role_model_id) {
      return NextResponse.json({ error: 'role_model_id is required.' }, { status: 400 })
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { error } = await supabaseAdmin
      .from('role_models')
      .delete()
      .eq('id', role_model_id)
      .eq('user_id', user.id)

    if (error) {
      console.error('remove error:', error)
      return NextResponse.json(
        { error: 'Could not remove this account. Please try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('remove error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
