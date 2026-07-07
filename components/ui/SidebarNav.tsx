'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const navItems = [
  {
    label: 'Discover',
    mobileLabel: 'Discover',
    href: '/discover',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16" aria-hidden>
        <path fillRule="evenodd" d="M3 4a1 1 0 0 1 1-1h12a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm0 5a1 1 0 0 1 1-1h12a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1zm0 5a1 1 0 0 1 1-1h12a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1z" clipRule="evenodd" />
      </svg>
    ),
  },
  {
    label: 'Role Models',
    mobileLabel: 'Role Models',
    href: '/role-models-feed',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16" aria-hidden>
        <path d="M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM17 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM12.93 17c.046-.327.07-.66.07-1a6.97 6.97 0 0 0-1.5-4.33A5 5 0 0 1 19 16v1h-6.07zM6 11a5 5 0 0 1 5 5v1H1v-1a5 5 0 0 1 5-5z" />
      </svg>
    ),
  },
  {
    label: 'My Role Models',
    mobileLabel: 'My List',
    href: '/role-models',
    icon: (
      <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16" aria-hidden>
        <path fillRule="evenodd" d="M10 1.5l2.472 5.222 5.764.729-4.243 4.03 1.115 5.71L10 14.347l-5.108 2.844 1.115-5.71-4.243-4.03 5.764-.729L10 1.5z" clipRule="evenodd" />
      </svg>
    ),
  },
]

export default function SidebarNav() {
  const pathname = usePathname()

  return (
    <>
      {/* ── Desktop sidebar ── */}
      <aside className="hidden md:flex flex-col w-56 min-h-screen bg-[#111] border-r border-[#2a2a2a] flex-shrink-0">
        <div className="px-5 py-6">
          <span className="text-[#f5f5f5] font-bold text-base tracking-tight">
            NichePresence
          </span>
        </div>

        <nav className="flex-1 px-3 space-y-0.5">
          {navItems.map(item => {
            const active = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#7c3aed]/15 text-[#7c3aed]'
                    : 'text-[#9ca3af] hover:text-[#f5f5f5] hover:bg-[#1a1a1a]'
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            )
          })}
        </nav>
      </aside>

      {/* ── Mobile bottom bar ── */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex bg-[#111] border-t border-[#2a2a2a]">
        {navItems.map(item => {
          const active = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 flex flex-col items-center gap-1 py-3 text-xs font-medium transition-colors ${
                active ? 'text-[#7c3aed]' : 'text-[#9ca3af] hover:text-[#f5f5f5]'
              }`}
            >
              {item.icon}
              {item.mobileLabel}
            </Link>
          )
        })}
      </nav>
    </>
  )
}
