'use client'

import { useState } from 'react'

// ── Types ──────────────────────────────────────────────────────────────────

type CommentType = 'insight' | 'experience' | 'contrast'

interface Props {
  type: CommentType
  text: string
  editedText: string | null
  rating: number
  used: boolean
  onRate: (rating: 1 | -1 | 0) => void
  onEdit: (newText: string) => void
  onMarkUsed: () => void
}

// ── Constants ──────────────────────────────────────────────────────────────

const TYPE_BADGE: Record<CommentType, { label: string; className: string }> = {
  insight: { label: 'INSIGHT', className: 'bg-[#7c3aed] text-white' },
  experience: { label: 'EXPERIENCE', className: 'bg-[#0f766e] text-white' },
  contrast: { label: 'CONTRAST', className: 'bg-[#b45309] text-white' },
}

// ── Icons ──────────────────────────────────────────────────────────────────

function PencilIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.5 3.5a1.5 1.5 0 0 1 2.12 2.12L6.5 14.75l-3 1 1-3L13.5 3.5z" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="7" y="7" width="9" height="9" rx="1.5" />
      <path d="M4.5 12.5h-1a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v1" />
    </svg>
  )
}

function ThumbsUpIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 8.5v7h-2a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h2zm0 0l3-5a1.5 1.5 0 0 1 3 1v3h3.2a1.5 1.5 0 0 1 1.47 1.8l-.9 4.5a1.5 1.5 0 0 1-1.47 1.2H7" />
    </svg>
  )
}

function ThumbsDownIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 11.5v-7h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h2zm0 0l3 5a1.5 1.5 0 0 0 3-1v-3h3.2a1.5 1.5 0 0 0 1.47-1.8l-.9-4.5a1.5 1.5 0 0 0-1.47-1.2H7" />
    </svg>
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function CommentCard({
  type, text, editedText, rating, used, onRate, onEdit, onMarkUsed,
}: Props) {
  const [isEditing, setIsEditing] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [copied, setCopied] = useState(false)

  const displayedText = editedText ?? text
  const badge = TYPE_BADGE[type]

  function startEditing() {
    setDraftText(displayedText)
    setIsEditing(true)
  }

  function handleSave() {
    onEdit(draftText)
    setIsEditing(false)
  }

  function handleCancel() {
    setIsEditing(false)
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(displayedText)
    } catch {
      // Clipboard access denied — ignore, nothing else we can do here.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    if (!used) onMarkUsed()
  }

  function handleThumbsUp() {
    onRate(rating === 1 ? 0 : 1)
  }

  function handleThumbsDown() {
    onRate(rating === -1 ? 0 : -1)
  }

  return (
    <div className="bg-[#222222] border border-[#2a2a2a] rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className={`px-2 py-0.5 text-[11px] font-bold tracking-wide rounded-full ${badge.className}`}>
          {badge.label}
        </span>
        {!isEditing && (
          <button
            onClick={startEditing}
            aria-label="Edit comment"
            className="w-6 h-6 flex items-center justify-center rounded text-[#9ca3af] hover:text-[#f5f5f5] hover:bg-[#2a2a2a] transition-colors"
          >
            <PencilIcon />
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-2">
          <textarea
            value={draftText}
            onChange={e => setDraftText(e.target.value)}
            rows={4}
            className="w-full px-3 py-2 bg-[#0f0f0f] border border-[#2a2a2a] focus:border-[#7c3aed] rounded-lg text-[#f5f5f5] text-sm leading-relaxed outline-none transition-colors resize-none"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#7c3aed] hover:bg-[#6d28d9] rounded-lg transition-colors"
            >
              Save
            </button>
            <button
              onClick={handleCancel}
              className="px-3 py-1.5 text-xs font-medium text-[#9ca3af] hover:text-[#f5f5f5] bg-[#2a2a2a] hover:bg-[#333] rounded-lg transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[#f5f5f5] text-sm leading-relaxed whitespace-pre-wrap">{displayedText}</p>
      )}

      {!isEditing && (
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="px-3 py-1.5 text-xs font-medium text-[#9ca3af] hover:text-[#f5f5f5] bg-[#2a2a2a] hover:bg-[#333] rounded-lg transition-colors flex items-center gap-1.5"
            >
              <CopyIcon />
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button
              onClick={handleThumbsUp}
              aria-label="Thumbs up"
              className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${
                rating === 1
                  ? 'text-[#10b981] bg-[#10b981]/10'
                  : 'text-[#9ca3af] hover:text-[#f5f5f5] hover:bg-[#2a2a2a]'
              }`}
            >
              <ThumbsUpIcon />
            </button>
            <button
              onClick={handleThumbsDown}
              aria-label="Thumbs down"
              className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${
                rating === -1
                  ? 'text-[#ef4444] bg-[#ef4444]/10'
                  : 'text-[#9ca3af] hover:text-[#f5f5f5] hover:bg-[#2a2a2a]'
              }`}
            >
              <ThumbsDownIcon />
            </button>
          </div>
          {used && (
            <span className="px-2 py-0.5 text-[11px] font-medium text-[#9ca3af] bg-[#2a2a2a] rounded-full">
              Used
            </span>
          )}
        </div>
      )}
    </div>
  )
}
