'use client'

import { useState } from 'react'
import CommentSection from '@/components/comments/CommentSection'

// ── Types ──────────────────────────────────────────────────────────────────

interface Post {
  id: string
  content: string
  posted_at: string
  like_count: number
  reply_count: number
  retweet_count: number
  author_handle: string
  author_display_name: string
  author_profile_image: string
  author_follower_count: number
  source: 'role_model' | 'keyword'
}

interface Props {
  post: Post
}

// ── Constants ──────────────────────────────────────────────────────────────

const TRUNCATE_LENGTH = 280

// ── Utilities ──────────────────────────────────────────────────────────────

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toString()
}

function formatRelativeTime(postedAt: string): string {
  const posted = new Date(postedAt).getTime()
  if (Number.isNaN(posted)) return ''
  const diffMinutes = Math.floor((Date.now() - posted) / (1000 * 60))
  if (diffMinutes < 1) return 'just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}d ago`
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Avatar({ name, imageUrl }: { name: string; imageUrl: string }) {
  const [imgError, setImgError] = useState(false)
  if (imageUrl && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={name}
        onError={() => setImgError(true)}
        className="w-9 h-9 rounded-full object-cover flex-shrink-0 select-none"
      />
    )
  }
  return (
    <div className="w-9 h-9 rounded-full bg-[#7c3aed]/20 text-[#7c3aed] flex items-center justify-center font-semibold text-xs flex-shrink-0 select-none">
      {name?.charAt(0).toUpperCase() ?? '?'}
    </div>
  )
}

function HeartIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 17s-6.5-4.06-6.5-8.5A3.75 3.75 0 0 1 10 6.1a3.75 3.75 0 0 1 6.5 2.4C16.5 12.94 10 17 10 17z" />
    </svg>
  )
}

function ReplyIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 12V6A1.5 1.5 0 0 1 4 4.5z" />
    </svg>
  )
}

function RetweetIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 6.5h8a2 2 0 0 1 2 2V11" />
      <path d="M7 4.5L5 6.5l2 2" />
      <path d="M15 13.5H7a2 2 0 0 1-2-2V9" />
      <path d="M13 15.5l2-2-2-2" />
    </svg>
  )
}

function StatItem({ icon, count }: { icon: React.ReactNode; count: number }) {
  return (
    <div className="flex items-center gap-1.5 text-[#9ca3af] text-sm">
      {icon}
      <span>{formatCount(count)}</span>
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function PostCard({ post }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const isLong = post.content.length > TRUNCATE_LENGTH
  const displayedContent = isLong && !expanded
    ? `${post.content.slice(0, TRUNCATE_LENGTH).trimEnd()}…`
    : post.content

  return (
    <div className="bg-[#1a1a1a] border border-[#2a2a2a] hover:border-[#3a3a3a] rounded-xl p-4 transition-colors space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar name={post.author_display_name || post.author_handle} imageUrl={post.author_profile_image} />
          <div className="min-w-0 flex items-baseline gap-1.5">
            <p className="font-bold text-[#f5f5f5] text-sm truncate">{post.author_display_name || post.author_handle}</p>
            <p className="text-[#9ca3af] text-sm truncate">
              @{post.author_handle} · {formatCount(post.author_follower_count)} followers
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {post.source === 'role_model' && (
            <span className="px-2 py-0.5 text-[11px] font-medium text-[#7c3aed] bg-[#7c3aed]/10 rounded-full">
              Role Model
            </span>
          )}
          <span className="text-xs text-[#9ca3af] whitespace-nowrap">{formatRelativeTime(post.posted_at)}</span>
        </div>
      </div>

      <div>
        <p className="text-[#f5f5f5] text-sm leading-relaxed whitespace-pre-wrap">{displayedContent}</p>
        {isLong && (
          <button
            onClick={() => setExpanded(e => !e)}
            className="text-[#7c3aed] text-sm font-medium hover:underline mt-1"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>

      <div className="flex items-center gap-4 pt-1">
        <StatItem icon={<HeartIcon />} count={post.like_count} />
        <StatItem icon={<ReplyIcon />} count={post.reply_count} />
        <StatItem icon={<RetweetIcon />} count={post.retweet_count} />
      </div>

      <button
        onClick={() => setCommentsOpen(o => !o)}
        className="w-full px-4 py-2.5 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium rounded-lg transition-colors"
      >
        {commentsOpen ? 'Hide Comments' : 'Generate Comments'}
      </button>

      {commentsOpen && (
        <CommentSection
          open={commentsOpen}
          postId={post.id}
          postContent={post.content}
          postAuthorHandle={post.author_handle}
        />
      )}
    </div>
  )
}
