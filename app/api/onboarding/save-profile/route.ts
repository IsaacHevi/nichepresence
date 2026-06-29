import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    const token = authHeader?.replace('Bearer ', '').trim()

    if (!token) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    // Validate the JWT by calling Supabase with the explicit token
    const supabaseAuth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser(token)

    if (authError || !user) {
      return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 })
    }

    const body = await request.json()
    const { primary_niche, sub_niche, content_angle, target_follower_description, voice_traits } = body

    // Use service role so the update isn't blocked by RLS
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const { error } = await supabaseAdmin
      .from('profiles')
      .update({
        niche_profile: { primary_niche, sub_niche, content_angle, target_follower_description, voice_traits },
        onboarding_complete: true,
      })
      .eq('id', user.id)

    if (error) {
      console.error('save-profile error:', error)
      return NextResponse.json({ error: 'Failed to save profile.' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('save-profile error:', err)
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 })
  }
}
