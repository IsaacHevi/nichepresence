import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const TWITTER_BASE = 'https://api.twitterapi.io'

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
    const handle = (body.x_handle ?? '').replace(/@/g, '').trim()

    if (!handle) {
      return NextResponse.json({ error: 'Please enter a valid X handle.' }, { status: 400 })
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

    const res = await fetch(
      `${TWITTER_BASE}/twitter/user/info?userName=${encodeURIComponent(handle)}`,
      { headers: { 'x-api-key': process.env.TWITTER_API_KEY! } }
    )

    if (!res.ok) {
      return NextResponse.json(
        { error: 'Account not found. Please check the handle and try again.' },
        { status: 400 }
      )
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    // TwitterAPI.io /user/info returns { data: { id, name, userName, followers, ... } }
    const userObj = data?.data ?? null

    if (!userObj?.userName || userObj?.unavailable) {
      return NextResponse.json(
        { error: 'Account not found. Please check the handle and try again.' },
        { status: 400 }
      )
    }

    const display_name: string = userObj.name ?? handle
    const follower_count: number = Number(userObj.followers ?? userObj.followers_count ?? 0)

    const { error: insertError } = await supabaseAdmin.from('role_models').insert({
      user_id: user.id,
      x_handle: handle,
      display_name,
      follower_count,
      relevance_score: null,
    })

    if (insertError) {
      console.error('add-manual insert error:', insertError)
      return NextResponse.json(
        { error: 'Could not add this account. Please try again.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true, x_handle: handle, display_name, follower_count })
  } catch (err) {
    console.error('add-manual error:', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
