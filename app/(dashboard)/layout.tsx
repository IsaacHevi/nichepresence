import SidebarNav from '@/components/ui/SidebarNav'
import { FeedProvider } from '@/lib/feed-context'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0f0f0f] md:flex">
      <SidebarNav />
      <main className="flex-1 min-h-screen pb-16 md:pb-0">
        <FeedProvider>
          {children}
        </FeedProvider>
      </main>
    </div>
  )
}
