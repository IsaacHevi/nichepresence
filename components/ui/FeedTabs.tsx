'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { label: 'Discover', href: '/discover' },
  { label: 'Role Models', href: '/role-models-feed' },
]

export default function FeedTabs() {
  const pathname = usePathname()

  return (
    <div className="flex border-b border-[#2a2a2a]">
      {TABS.map(tab => {
        const active = pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`flex-1 text-center py-3 text-sm font-semibold border-b-2 -mb-px transition-colors ${
              active
                ? 'text-[#f5f5f5] border-[#7c3aed]'
                : 'text-[#9ca3af] border-transparent hover:text-[#f5f5f5] hover:border-[#3a3a3a]'
            }`}
          >
            {tab.label}
          </Link>
        )
      })}
    </div>
  )
}
