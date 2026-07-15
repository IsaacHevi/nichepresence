'use client'

import { useRef, useState } from 'react'
import CommentCard from '@/components/comments/CommentCard'

// ── Types ──────────────────────────────────────────────────────────────────

type CommentType = 'insight' | 'experience' | 'contrast'

interface CommentsData {
  id: string
  comment_insight: string
  comment_experience: string
  comment_contrast: string
  insight_edited: string | null
  experience_edited: string | null
  contrast_edited: string | null
  insight_rating: number
  experience_rating: number
  contrast_rating: number
  insight_used?: boolean
  experience_used?: boolean
  contrast_used?: boolean
}

// ── Main component ─────────────────────────────────────────────────────────

export default function DashboardPage() {
  const [tweetText, setTweetText] = useState('')
  const [authorHandle, setAuthorHandle] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [comments, setComments] = useState<CommentsData | null>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  async function handleGenerate() {
    if (tweetText.trim().length < 10) {
      setError('Please paste the full tweet text before generating.')
      return
    }

    setError(null)
    setLoading(true)
    try {
      const res = await fetch('/api/comments/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          post_id: crypto.randomUUID(),
          post_content: tweetText,
          post_author_handle: authorHandle.trim() || 'unknown',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError('Could not generate comments. Please try again.')
        setLoading(false)
        return
      }
      setComments(data)
      setLoading(false)
      requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    } catch {
      setError('Could not generate comments. Please try again.')
      setLoading(false)
    }
  }

  async function handleRate(commentType: CommentType, rating: 1 | -1 | 0) {
    if (!comments) return
    try {
      const res = await fetch('/api/comments/rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment_id: comments.id, comment_type: commentType, rating }),
      })
      if (!res.ok) return
      setComments(prev => prev ? { ...prev, [`${commentType}_rating`]: rating } : prev)
    } catch {
      // Best-effort — rating is a minor interaction, not worth surfacing an error for.
    }
  }

  async function handleEdit(commentType: CommentType, newText: string) {
    if (!comments) return
    try {
      const res = await fetch('/api/comments/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment_id: comments.id, comment_type: commentType, edited_text: newText }),
      })
      if (!res.ok) return
      setComments(prev => prev ? { ...prev, [`${commentType}_edited`]: newText } : prev)
    } catch {
      // Best-effort — same as above.
    }
  }

  async function handleMarkUsed(commentType: CommentType) {
    if (!comments) return
    try {
      const res = await fetch('/api/comments/mark-used', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment_id: comments.id, comment_type: commentType }),
      })
      if (!res.ok) return
      setComments(prev => prev ? { ...prev, [`${commentType}_used`]: true } : prev)
    } catch {
      // Best-effort — same as above.
    }
  }

  const isEmpty = tweetText.trim().length === 0

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-10">
      <p className="text-sm text-[#9ca3af]">
        Welcome back — paste any tweet from your niche and get comments worth posting.
      </p>

      <div className="space-y-5">
        <div className="space-y-2">
          <label htmlFor="tweet-text" className="block text-xs font-medium text-[#9ca3af]">
            Tweet to comment on
          </label>
          <textarea
            id="tweet-text"
            value={tweetText}
            onChange={e => {
              setTweetText(e.target.value)
              if (error) setError(null)
            }}
            placeholder="Paste a tweet here…"
            style={{ minHeight: '140px' }}
            className="w-full px-4 py-3.5 bg-[#1a1a1a] border border-[#2a2a2a] focus:border-[#7c3aed] focus:shadow-[0_0_0_4px_rgba(124,58,237,0.18)] rounded-xl text-[#f5f5f5] text-[15px] leading-relaxed outline-none transition-all duration-150 resize-y placeholder:text-[#6b7280]"
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#9ca3af]">{tweetText.length} characters</p>
          </div>
          {error && <p className="text-xs text-[#ef4444]">{error}</p>}
        </div>

        <div className="space-y-2">
          <label htmlFor="author-handle" className="block text-xs font-medium text-[#9ca3af]">
            Tweet author&apos;s @handle (optional)
          </label>
          <input
            id="author-handle"
            type="text"
            value={authorHandle}
            onChange={e => setAuthorHandle(e.target.value)}
            placeholder="@handle"
            className="w-full px-4 py-2.5 bg-[#1a1a1a] border border-[#2a2a2a] focus:border-[#7c3aed] focus:shadow-[0_0_0_4px_rgba(124,58,237,0.18)] rounded-xl text-[#f5f5f5] text-sm outline-none transition-all duration-150 placeholder:text-[#6b7280]"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={isEmpty || loading}
          className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-[#7c3aed] hover:bg-[#6d28d9] disabled:bg-[#2a2a2a] disabled:text-[#6b7280] disabled:cursor-not-allowed transition-colors"
        >
          {loading ? 'Generating…' : 'Generate Comments'}
        </button>
      </div>

      {comments && (
        <div ref={resultsRef} className="space-y-4 scroll-mt-8">
          <div>
            <h2 className="text-lg font-semibold text-[#f5f5f5]">Your comments</h2>
            <p className="text-xs text-[#9ca3af] mt-0.5">Pick one, edit it, and post it yourself.</p>
          </div>
          <div className="space-y-3">
            <CommentCard
              type="insight"
              text={comments.comment_insight}
              editedText={comments.insight_edited}
              rating={comments.insight_rating}
              used={comments.insight_used ?? false}
              onRate={rating => handleRate('insight', rating)}
              onEdit={newText => handleEdit('insight', newText)}
              onMarkUsed={() => handleMarkUsed('insight')}
            />
            <CommentCard
              type="experience"
              text={comments.comment_experience}
              editedText={comments.experience_edited}
              rating={comments.experience_rating}
              used={comments.experience_used ?? false}
              onRate={rating => handleRate('experience', rating)}
              onEdit={newText => handleEdit('experience', newText)}
              onMarkUsed={() => handleMarkUsed('experience')}
            />
            <CommentCard
              type="contrast"
              text={comments.comment_contrast}
              editedText={comments.contrast_edited}
              rating={comments.contrast_rating}
              used={comments.contrast_used ?? false}
              onRate={rating => handleRate('contrast', rating)}
              onEdit={newText => handleEdit('contrast', newText)}
              onMarkUsed={() => handleMarkUsed('contrast')}
            />
          </div>
        </div>
      )}
    </div>
  )
}
