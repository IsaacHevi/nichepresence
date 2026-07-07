'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import CommentCard from './CommentCard'

// ── Types ──────────────────────────────────────────────────────────────────

type CommentType = 'insight' | 'experience' | 'contrast'

interface CommentsData {
  cached: boolean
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

interface Props {
  open: boolean
  postId: string
  postContent: string
  postAuthorHandle: string
}

// ── Sub-components ─────────────────────────────────────────────────────────

function CommentSkeleton() {
  return (
    <div className="bg-[#222222] border border-[#2a2a2a] rounded-xl p-4 space-y-3 animate-pulse">
      <div className="h-4 w-20 bg-[#2a2a2a] rounded-full" />
      <div className="space-y-2">
        <div className="h-3 w-full bg-[#2a2a2a] rounded" />
        <div className="h-3 w-4/5 bg-[#2a2a2a] rounded" />
      </div>
      <div className="h-7 w-full bg-[#2a2a2a] rounded-lg" />
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function CommentSection({ open, postId, postContent, postAuthorHandle }: Props) {
  const [comments, setComments] = useState<CommentsData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Guards against React Strict Mode's dev-mode double-invoke of effects (and any
  // other double-fire path) launching two concurrent generate requests for one
  // mount — a ref survives that double-invoke without resetting, unlike state.
  const hasFetchedRef = useRef(false)

  const fetchComments = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/comments/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          post_id: postId,
          post_content: postContent,
          post_author_handle: postAuthorHandle,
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
    } catch {
      setError('Could not generate comments. Please try again.')
      setLoading(false)
    }
  }, [postId, postContent, postAuthorHandle])

  useEffect(() => {
    if (open && comments === null && !hasFetchedRef.current) {
      hasFetchedRef.current = true
      fetchComments()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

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

  return (
    <div className="space-y-3">
      {loading && (
        <div className="space-y-3">
          <p className="text-xs text-[#9ca3af] text-center">Generating comments…</p>
          <CommentSkeleton />
          <CommentSkeleton />
          <CommentSkeleton />
        </div>
      )}

      {error && (
        <div className="border border-[#2a2a2a] rounded-xl p-6 text-center space-y-3">
          <p className="text-[#9ca3af] text-sm">{error}</p>
          <button
            onClick={fetchComments}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium rounded-lg transition-colors"
          >
            Try again
          </button>
        </div>
      )}

      {comments && (
        <div className="space-y-3">
          {comments.cached && (
            <p className="text-xs text-[#9ca3af]/70 italic">Previously generated</p>
          )}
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
      )}
    </div>
  )
}
