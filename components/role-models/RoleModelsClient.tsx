'use client'

import { useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'

// ── Types ──────────────────────────────────────────────────────────────────

interface RoleModel {
  id: string
  user_id: string
  x_handle: string
  display_name: string | null
  follower_count: number | null
  relevance_score: number | null
  added_at: string
}

interface Suggestion {
  id: string
  user_id: string
  x_handle: string
  display_name: string | null
  follower_count: number | null
  relevance_score: number | null
  reason: string | null
  profile_image_url: string | null
  sub_niches: string[] | null
  status: string
  suggested_at: string
}

interface Props {
  initialRoleModels: RoleModel[]
  initialSuggestions: Suggestion[]
  initialFilterMin?: number | null
  initialFilterMax?: number | null
}

// ── Constants ──────────────────────────────────────────────────────────────

const PRESETS = [
  { label: 'Under 5K',    min: 0,        max: 5_000 },
  { label: '5K – 25K',   min: 5_000,    max: 25_000 },
  { label: '25K – 100K', min: 25_000,   max: 100_000 },
  { label: '100K – 500K',min: 100_000,  max: 500_000 },
  { label: '500K+',       min: 500_000, max: 10_000_000 },
]

// ── Utilities ──────────────────────────────────────────────────────────────

function formatCount(n: number | null | undefined): string {
  if (n == null) return '—'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toString()
}

async function getToken(): Promise<string | null> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token ?? null
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Avatar({ name, imageUrl }: { name: string; imageUrl?: string | null }) {
  if (imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={imageUrl}
        alt={name}
        className="w-10 h-10 rounded-full object-cover flex-shrink-0 select-none"
      />
    )
  }
  return (
    <div className="w-10 h-10 rounded-full bg-[#7c3aed]/20 text-[#7c3aed] flex items-center justify-center font-semibold text-sm flex-shrink-0 select-none">
      {name?.charAt(0).toUpperCase() ?? '?'}
    </div>
  )
}

function ExternalLinkIcon() {
  return (
    <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 4.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3" />
      <path d="M9.5 4.5h6v6" />
      <path d="M15.5 4.5l-7 7" />
    </svg>
  )
}

function ViewOnXLink({ handle, variant = 'icon' }: { handle: string; variant?: 'icon' | 'text' }) {
  const href = `https://x.com/${handle}`
  if (variant === 'text') {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm font-medium text-[#9ca3af] hover:text-[#7c3aed] transition-colors flex items-center gap-1"
      >
        View on X <ExternalLinkIcon />
      </a>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View @${handle} on X`}
      title="View on X"
      className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded text-[#9ca3af] hover:text-[#7c3aed] hover:bg-[#7c3aed]/10 transition-colors"
    >
      <ExternalLinkIcon />
    </a>
  )
}

function Spinner({ size = 'sm' }: { size?: 'sm' | 'xs' }) {
  return (
    <div className={`${size === 'xs' ? 'w-3 h-3 border' : 'w-4 h-4 border-2'} border-current border-t-transparent rounded-full animate-spin flex-shrink-0`} />
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" width="14" height="14" className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
      <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
    </svg>
  )
}

// ── Main component ─────────────────────────────────────────────────────────

export default function RoleModelsClient({
  initialRoleModels,
  initialSuggestions,
  initialFilterMin,
  initialFilterMax,
}: Props) {
  const [roleModels, setRoleModels] = useState<RoleModel[]>(initialRoleModels)
  const [suggestions, setSuggestions] = useState<Suggestion[]>(initialSuggestions)
  const [isDiscovering, setIsDiscovering] = useState(false)
  const [discoverError, setDiscoverError] = useState<string | null>(null)
  const [tooFew, setTooFew] = useState(false)
  const [hasSearched, setHasSearched] = useState(initialSuggestions.length > 0)

  const [filterOpen, setFilterOpen] = useState(false)
  const [filterMin, setFilterMin] = useState(initialFilterMin != null ? String(initialFilterMin) : '')
  const [filterMax, setFilterMax] = useState(initialFilterMax != null ? String(initialFilterMax) : '')

  const [manualHandle, setManualHandle] = useState('')
  const [isAddingManual, setIsAddingManual] = useState(false)
  const [manualError, setManualError] = useState<string | null>(null)

  const [removingId, setRemovingId] = useState<string | null>(null)
  const [acceptingId, setAcceptingId] = useState<string | null>(null)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [fadingIds, setFadingIds] = useState<Set<string>>(new Set())

  const handleDiscover = useCallback(async (opts?: { min?: number; max?: number; append?: boolean }) => {
    setIsDiscovering(true)
    setDiscoverError(null)
    setTooFew(false)
    setHasSearched(true)
    const token = await getToken()
    if (!token) {
      setDiscoverError('Session expired. Please log in again.')
      setIsDiscovering(false)
      return
    }
    const body: Record<string, number> = {}
    if (opts?.min !== undefined) body.follower_min = opts.min
    if (opts?.max !== undefined) body.follower_max = opts.max

    const res = await fetch('/api/role-models/discover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (!res.ok) {
      setDiscoverError(data.error ?? 'Could not find suggestions. Please try again.')
      setIsDiscovering(false)
      return
    }
    if (data.too_few) {
      setTooFew(true)
      if (!opts?.append) setFilterOpen(true)
      setIsDiscovering(false)
      return
    }
    setSuggestions(prev => opts?.append ? [...prev, ...(data.suggestions ?? [])] : (data.suggestions ?? []))
    setIsDiscovering(false)
  }, [])

  function fadeOut(id: string, then: () => void) {
    setFadingIds(prev => new Set(Array.from(prev).concat(id)))
    setTimeout(() => {
      then()
      setFadingIds(prev => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 250)
  }

  async function handleAccept(suggestion: Suggestion) {
    setAcceptingId(suggestion.id)
    const token = await getToken()
    if (!token) { setAcceptingId(null); return }

    const res = await fetch('/api/role-models/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ suggestion_id: suggestion.id }),
    })
    const data = await res.json()
    setAcceptingId(null)
    if (!res.ok) {
      setDiscoverError(data.error ?? 'Could not add this account. Please try again.')
      return
    }
    fadeOut(suggestion.id, () => {
      setSuggestions(prev => prev.filter(s => s.id !== suggestion.id))
      setRoleModels(prev => [
        {
          id: `tmp-${suggestion.id}`,
          user_id: suggestion.user_id,
          x_handle: suggestion.x_handle,
          display_name: suggestion.display_name,
          follower_count: suggestion.follower_count,
          relevance_score: suggestion.relevance_score,
          added_at: new Date().toISOString(),
        },
        ...prev,
      ])
    })
  }

  async function handleReject(id: string) {
    setRejectingId(id)
    const token = await getToken()
    if (!token) { setRejectingId(null); return }

    const res = await fetch('/api/role-models/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ suggestion_id: id }),
    })
    setRejectingId(null)
    if (!res.ok) return
    fadeOut(id, () => setSuggestions(prev => prev.filter(s => s.id !== id)))
  }

  async function handleRemove(id: string) {
    setRemovingId(id)
    const token = await getToken()
    if (!token) { setRemovingId(null); return }

    const res = await fetch('/api/role-models/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ role_model_id: id }),
    })
    setRemovingId(null)
    if (!res.ok) return
    setRoleModels(prev => prev.filter(rm => rm.id !== id))
  }

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault()
    setManualError(null)
    setIsAddingManual(true)
    const token = await getToken()
    if (!token) {
      setManualError('Session expired. Please log in again.')
      setIsAddingManual(false)
      return
    }
    const res = await fetch('/api/role-models/add-manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ x_handle: manualHandle }),
    })
    const data = await res.json()
    setIsAddingManual(false)
    if (!res.ok) {
      setManualError(data.error ?? 'Something went wrong. Please try again.')
      return
    }
    setRoleModels(prev => [
      {
        id: `manual-${Date.now()}`,
        user_id: '',
        x_handle: data.x_handle,
        display_name: data.display_name,
        follower_count: data.follower_count,
        relevance_score: null,
        added_at: new Date().toISOString(),
      },
      ...prev,
    ])
    setManualHandle('')
  }

  function resolveFilters() {
    const min = filterMin.trim() !== '' ? Number(filterMin) : null
    const max = filterMax.trim() !== '' ? Number(filterMax) : null
    const resolvedMin = min !== null ? min : max !== null ? 0 : 5000
    const resolvedMax = max !== null ? max : min !== null ? 10_000_000 : 20_000
    return { min: resolvedMin, max: resolvedMax }
  }

  function handleFindWithFilters() {
    handleDiscover(resolveFilters())
  }

  function handleFindMore() {
    handleDiscover({ ...resolveFilters(), append: true })
  }

  function applyPreset(min: number, max: number) {
    setFilterMin(String(min))
    setFilterMax(String(max))
  }

  function isPresetActive(min: number, max: number) {
    const curMin = filterMin.trim() !== '' ? Number(filterMin) : null
    const curMax = filterMax.trim() !== '' ? Number(filterMax) : null
    return curMin === min && curMax === max
  }

  const confirmedCount = roleModels.length
  const progressPercent = Math.min((confirmedCount / 8) * 100, 100)

  const activePreset = PRESETS.find(p => isPresetActive(p.min, p.max))
  const minFilled = filterMin.trim() !== ''
  const maxFilled = filterMax.trim() !== ''
  const isDefaultValues =
    (!minFilled || Number(filterMin) === 5000) &&
    (!maxFilled || Number(filterMax) === 20_000)
  const findButtonSuffix = activePreset?.label
    ?? ((minFilled || maxFilled) && !isDefaultValues ? 'Custom range' : null)

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-10">

      {/* ── Heading ── */}
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-[#f5f5f5]">Your Role Models</h1>
        <p className="text-[#9ca3af] text-sm leading-relaxed max-w-2xl">
          These are the accounts you&apos;ll monitor and engage with. The more relevant they are to
          your niche, the better your feed will be.
        </p>
      </div>

      {/* ── Progress ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          {confirmedCount === 0 ? (
            <span className="text-[#9ca3af]">Add your first role models below to activate your feed.</span>
          ) : confirmedCount >= 8 ? (
            <span className="flex items-center gap-3">
              <span className="text-[#10b981] font-medium">You&apos;re all set — your feed is ready.</span>
              <a href="#add-manually" className="text-[#7c3aed] hover:underline text-sm">Add more</a>
            </span>
          ) : (
            <span className="text-[#9ca3af]">
              <span className="text-[#f5f5f5] font-medium">{confirmedCount}</span> of 8 recommended accounts added.
            </span>
          )}
          <span className="text-[#9ca3af]">{confirmedCount} / 8</span>
        </div>
        <div className="h-1.5 bg-[#2a2a2a] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#7c3aed] rounded-full transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* ── Confirmed role models ── */}
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-[#f5f5f5]">Confirmed</h2>
        {roleModels.length === 0 ? (
          <div className="border border-[#2a2a2a] rounded-xl p-8 text-center text-[#9ca3af] text-sm">
            No role models added yet. Accept suggestions below or add one manually.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {roleModels.map(rm => (
              <div
                key={rm.id}
                className="bg-[#1a1a1a] border border-[#2a2a2a] hover:border-[#3a3a3a] rounded-xl p-4 flex items-start gap-3 transition-colors"
              >
                <Avatar name={rm.display_name ?? rm.x_handle} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-[#f5f5f5] text-sm truncate">{rm.display_name ?? rm.x_handle}</p>
                      <p className="text-xs text-[#9ca3af]">@{rm.x_handle}</p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <ViewOnXLink handle={rm.x_handle} />
                      <button
                        onClick={() => handleRemove(rm.id)}
                        disabled={removingId === rm.id}
                        aria-label="Remove"
                        className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded text-[#9ca3af] hover:text-[#ef4444] hover:bg-[#ef4444]/10 transition-colors disabled:opacity-40"
                      >
                        {removingId === rm.id ? <Spinner size="xs" /> : (
                          <svg viewBox="0 0 10 10" width="10" height="10" fill="currentColor">
                            <path d="M5.707 5l2.647-2.646a.5.5 0 0 0-.708-.708L5 4.293 2.354 1.646a.5.5 0 1 0-.708.708L4.293 5 1.646 7.646a.5.5 0 0 0 .708.708L5 5.707l2.646 2.647a.5.5 0 0 0 .708-.708L5.707 5z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-[#9ca3af]">
                    <div>
                      <p className="text-[#f5f5f5] font-medium">{formatCount(rm.follower_count)}</p>
                      <p>followers</p>
                    </div>
                    <div>
                      <p className="text-[#f5f5f5] font-medium">—</p>
                      <p>eng. rate</p>
                    </div>
                    <div>
                      <p className="text-[#f5f5f5] font-medium">—</p>
                      <p>posts/wk</p>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Add manually ── */}
      <div className="border-2 border-[#7c3aed]/40 bg-[#7c3aed]/5 rounded-xl p-5 space-y-4" id="add-manually">
        <div>
          <h2 className="text-lg font-semibold text-[#f5f5f5]">Add manually</h2>
          <p className="text-sm text-[#9ca3af] mt-1">
            The most reliable way to build your list right now. Know a specific account you want to
            monitor? Add them directly.
          </p>
        </div>
        <form onSubmit={handleAddManual} className="flex gap-2 max-w-md">
          <input
            type="text"
            value={manualHandle}
            onChange={e => { setManualHandle(e.target.value); setManualError(null) }}
            placeholder="@handle"
            className="flex-1 px-4 py-2.5 bg-[#0f0f0f] border border-[#2a2a2a] focus:border-[#7c3aed] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={isAddingManual || !manualHandle.trim()}
            className="px-4 py-2.5 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2 flex-shrink-0"
          >
            {isAddingManual ? <><Spinner /> Adding…</> : 'Add account'}
          </button>
        </form>
        {manualError && <p className="text-[#ef4444] text-sm">{manualError}</p>}
      </div>

      {/* ── Divider ── */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-[#2a2a2a]" />
        <span className="text-xs text-[#9ca3af] uppercase tracking-wide">Or search for suggestions</span>
        <div className="h-px flex-1 bg-[#2a2a2a]" />
      </div>

      {/* ── Filter section ── */}
      <div className="border border-[#2a2a2a] rounded-xl overflow-hidden">
        <button
          onClick={() => setFilterOpen(o => !o)}
          className="group w-full flex items-center justify-between px-5 py-4 hover:bg-[#1a1a1a] transition-colors text-left"
        >
          <div>
            <p className="text-sm font-medium text-[#9ca3af] group-hover:text-[#f5f5f5] transition-colors">Customise search</p>
            <p className="text-xs text-[#9ca3af] mt-0.5">Default: 5,000 – 20,000 followers. Tap to customise.</p>
          </div>
          <Chevron open={filterOpen} />
        </button>

        {filterOpen && (
          <div className="px-5 pb-5 space-y-5 border-t border-[#2a2a2a]">
            <div className="pt-5 space-y-1">
              <h2 className="text-base font-semibold text-[#f5f5f5]">Filter by follower count</h2>
              <p className="text-sm text-[#9ca3af]">What size accounts do you want to engage with?</p>
            </div>

            <p className="text-xs text-[#9ca3af]">Leave blank to use the default range of 5,000 – 20,000 followers.</p>

            <div className="flex gap-3">
              <div className="flex-1">
                <label className="block text-xs text-[#9ca3af] mb-1.5">Min followers</label>
                <input
                  type="number"
                  value={filterMin}
                  onChange={e => setFilterMin(e.target.value)}
                  placeholder="5,000 (default)"
                  min={0}
                  className="w-full px-3 py-2.5 bg-[#0f0f0f] border border-[#2a2a2a] focus:border-[#7c3aed] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm outline-none transition-colors"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs text-[#9ca3af] mb-1.5">Max followers</label>
                <input
                  type="number"
                  value={filterMax}
                  onChange={e => setFilterMax(e.target.value)}
                  placeholder="20,000 (default)"
                  min={0}
                  className="w-full px-3 py-2.5 bg-[#0f0f0f] border border-[#2a2a2a] focus:border-[#7c3aed] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm outline-none transition-colors"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESETS.map(preset => (
                <button
                  key={preset.label}
                  onClick={() => applyPreset(preset.min, preset.max)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    isPresetActive(preset.min, preset.max)
                      ? 'bg-[#7c3aed]/15 border-[#7c3aed]/50 text-[#7c3aed]'
                      : 'bg-transparent border-[#2a2a2a] text-[#9ca3af] hover:border-[#3a3a3a] hover:text-[#f5f5f5]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <button
              onClick={handleFindWithFilters}
              disabled={isDiscovering}
              className="flex items-center gap-2 px-4 py-2.5 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {isDiscovering
                ? <><Spinner /> Finding…</>
                : findButtonSuffix
                  ? `Find Role Models · ${findButtonSuffix}`
                  : 'Find Role Models'}
            </button>
          </div>
        )}
      </div>

      {/* ── Suggestions ── */}
      <div className="space-y-4 pb-8" id="suggestions">
        <div>
          <h2 className="text-xl font-semibold text-[#f5f5f5]">Suggested for you</h2>
          <p className="text-base text-[#9ca3af] mt-1">Based on your niche profile. Accept the ones that feel right.</p>
          <p className="text-sm text-[#9ca3af]/70 mt-2 italic leading-relaxed max-w-xl">
            Our search algorithm isn&apos;t the best just yet, so for the best results right now we
            recommend adding accounts manually that you already know and trust. We&apos;re constantly
            working to improve it.
          </p>
        </div>

        {isDiscovering && suggestions.length === 0 ? (
          <div className="border border-[#2a2a2a] rounded-xl p-12 flex items-center justify-center gap-3 text-[#9ca3af] text-base">
            <Spinner />
            Finding the best accounts for your niche…
          </div>
        ) : !hasSearched ? (
          <div className="border border-[#2a2a2a] rounded-xl p-10 text-center space-y-4">
            <p className="text-[#9ca3af] text-base">Ready to find role models based on your niche profile?</p>
            <button
              onClick={() => handleDiscover()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-sm font-medium rounded-lg transition-colors"
            >
              Find Role Models
            </button>
            {discoverError && <p className="text-[#ef4444] text-sm">{discoverError}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            {discoverError && <p className="text-[#ef4444] text-sm">{discoverError}</p>}
            {suggestions.length === 0 && !tooFew && (
              <div className="border border-[#2a2a2a] rounded-xl p-10 text-center">
                <p className="text-[#9ca3af] text-base">No suggestions found yet. Try a different follower range.</p>
              </div>
            )}
            {suggestions.map(suggestion => (
              <div
                key={suggestion.id}
                className={`bg-[#1a1a1a] border border-[#2a2a2a] hover:border-[#3a3a3a] rounded-xl p-4 transition-all duration-250 ${
                  fadingIds.has(suggestion.id) ? 'opacity-0 scale-[0.98]' : 'opacity-100 scale-100'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Avatar name={suggestion.display_name ?? suggestion.x_handle} imageUrl={suggestion.profile_image_url} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[#f5f5f5] text-base truncate">{suggestion.display_name ?? suggestion.x_handle}</p>
                        <p className="text-sm text-[#9ca3af]">@{suggestion.x_handle}</p>
                      </div>
                      <span className="text-sm text-[#9ca3af] flex-shrink-0">{formatCount(suggestion.follower_count)} followers</span>
                    </div>
                    {suggestion.sub_niches && suggestion.sub_niches.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {suggestion.sub_niches.map(tag => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 text-xs font-medium text-[#9ca3af] bg-[#2a2a2a] rounded-full"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <ViewOnXLink handle={suggestion.x_handle} variant="text" />
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleReject(suggestion.id)}
                          disabled={rejectingId === suggestion.id || acceptingId === suggestion.id}
                          className="px-3 py-1.5 text-sm font-medium text-[#9ca3af] hover:text-[#f5f5f5] bg-[#2a2a2a] hover:bg-[#333] rounded-lg transition-colors disabled:opacity-40 flex items-center gap-1.5"
                        >
                          {rejectingId === suggestion.id ? <><Spinner size="xs" /> Skipping…</> : '✗ Skip'}
                        </button>
                        <button
                          onClick={() => handleAccept(suggestion)}
                          disabled={acceptingId === suggestion.id || rejectingId === suggestion.id}
                          className="px-3 py-1.5 text-sm font-medium text-white bg-[#7c3aed] hover:bg-[#6d28d9] rounded-lg transition-colors disabled:opacity-40 flex items-center gap-1.5"
                        >
                          {acceptingId === suggestion.id ? <><Spinner size="xs" /> Adding…</> : '✓ Add'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {tooFew ? (
              <div className="border border-[#2a2a2a] rounded-xl p-6 text-center space-y-2">
                <p className="text-[#f5f5f5] text-base font-medium">Not enough matches found</p>
                <p className="text-[#9ca3af] text-base leading-relaxed max-w-sm mx-auto">
                  We couldn&apos;t find enough accounts with those settings. Try widening your follower count range, using different presets, or add accounts manually above.
                </p>
              </div>
            ) : (
              <div className="flex justify-center pt-2">
                <button
                  onClick={handleFindMore}
                  disabled={isDiscovering}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {isDiscovering
                    ? <><Spinner /> Finding more…</>
                    : suggestions.length > 0 ? 'Find 15 more accounts' : 'Find Role Models'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  )
}
