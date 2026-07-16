import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Pages under the (dashboard) route group — listed explicitly since the
// route group itself adds no URL segment, so these don't share a prefix.
// /onboarding is included so an unauthenticated (e.g. unconfirmed-email)
// visitor is redirected to /login instead of filling out the whole flow
// and only discovering they have no session at the final save step.
const PROTECTED_ROUTES = ['/dashboard', '/onboarding']

function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_ROUTES.some(route => pathname === route || pathname.startsWith(`${route}/`))
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session — must be called before any redirect logic
  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // Protect dashboard + onboarding routes
  if (isProtectedRoute(pathname)) {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url))
    }

    // Skip the onboarding-complete check on /onboarding itself — otherwise
    // an incomplete profile redirects to /onboarding from /onboarding, looping.
    if (pathname !== '/onboarding') {
      const { data: profile } = await supabase
        .from('profiles')
        .select('onboarding_complete')
        .eq('id', user.id)
        .single()

      if (!profile?.onboarding_complete) {
        return NextResponse.redirect(new URL('/onboarding', request.url))
      }
    }
  }

  // Redirect logged-in users away from auth pages
  if (user && (pathname === '/login' || pathname === '/signup')) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('onboarding_complete')
      .eq('id', user.id)
      .single()

    const destination = profile?.onboarding_complete ? '/dashboard' : '/onboarding'
    return NextResponse.redirect(new URL(destination, request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all paths except static files and Next.js internals.
     * Required by @supabase/ssr to keep the session cookie fresh.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
