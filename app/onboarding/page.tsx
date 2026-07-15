'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Step =
  | 'welcome'
  | 'account-check'
  | 'path-a-handle'
  | 'path-b-topics'
  | 'path-b-style'
  | 'path-b-audience'
  | 'path-b-voice'
  | 'profile-card'
  | 'transition'

interface DisplayProfile {
  primary_niche: string
  sub_niche: string
  content_angle: string
  target_follower_description: string
  voice: string
}

interface NicheProfileResponse {
  primary_niche: string
  sub_niche: string
  content_angle: string
  target_follower_description: string
  voice_traits: string[]
}

type VoiceKey = 'formality' | 'length' | 'type'

interface VoiceSelections {
  formality: string | null
  length: string | null
  type: string | null
}

const STEP_PROGRESS: Record<Step, number> = {
  'welcome': 5,
  'account-check': 15,
  'path-a-handle': 45,
  'path-b-topics': 30,
  'path-b-style': 45,
  'path-b-audience': 60,
  'path-b-voice': 75,
  'profile-card': 90,
  'transition': 100,
}

const EMPTY_PROFILE: DisplayProfile = {
  primary_niche: '',
  sub_niche: '',
  content_angle: '',
  target_follower_description: '',
  voice: '',
}

const TOPICS = [
  'SaaS / Indie Hacking',
  'Personal Finance',
  'Marketing & Growth',
  'AI & Technology',
  'Fitness & Health',
  'Creator Economy',
  'Investing',
  'Productivity',
  'Web3 / Crypto',
  'Parenting',
  'Career & Leadership',
  'Design & Creativity',
]

const CONTENT_STYLES = [
  { emoji: '🎓', label: 'Educator', desc: 'I teach concepts, frameworks, and lessons' },
  { emoji: '🏗️', label: 'Builder in Public', desc: 'I share my journey, wins, and failures as I build' },
  { emoji: '🔥', label: 'Contrarian', desc: 'I challenge common thinking and share unpopular opinions' },
  { emoji: '📰', label: 'Curator', desc: 'I find and share the best content in my space' },
  { emoji: '📊', label: 'Case Studies', desc: 'I break down real examples and results' },
  { emoji: '💬', label: 'Opinion Leader', desc: 'I share strong takes on trends and news' },
]

const AUDIENCE_OPTIONS = [
  'Early-stage founders trying to get their first users',
  'Developers thinking about going indie',
  'SaaS founders struggling with growth',
  'Product managers wanting to build their own thing',
  'People learning to invest and build wealth',
  'Creators trying to monetise their audience',
  'Professionals wanting to grow their personal brand',
  'Investors and people looking for interesting builders to follow',
]

const VOICE_PAIRS: { key: VoiceKey; options: [string, string] }[] = [
  { key: 'formality', options: ['Formal', 'Casual'] },
  { key: 'length', options: ['Short and punchy', 'Detailed and thorough'] },
  { key: 'type', options: ['Data-driven', 'Story-driven'] },
]

const PROFILE_FIELDS: { key: keyof DisplayProfile; icon: string; label: string }[] = [
  { key: 'primary_niche', icon: '🎯', label: 'Your Niche' },
  { key: 'sub_niche', icon: '🔍', label: 'Your Sub-Niche' },
  { key: 'content_angle', icon: '📢', label: 'Your Content Angle' },
  { key: 'target_follower_description', icon: '👤', label: 'Your Dream Follower' },
  { key: 'voice', icon: '✍️', label: 'Your Voice' },
]

function toDisplayProfile(r: NicheProfileResponse): DisplayProfile {
  return {
    primary_niche: r.primary_niche ?? '',
    sub_niche: r.sub_niche ?? '',
    content_angle: r.content_angle ?? '',
    target_follower_description: r.target_follower_description ?? '',
    voice: Array.isArray(r.voice_traits) ? r.voice_traits.join(' · ') : '',
  }
}

function PencilIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function Spinner() {
  return (
    <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin flex-shrink-0" />
  )
}

function InlineError({ message }: { message: string }) {
  return (
    <p className="text-[#ef4444] text-sm bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-lg px-3 py-2">
      {message}
    </p>
  )
}

export default function OnboardingPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('welcome')
  const [loading, setLoading] = useState(false)

  // Path A
  const [xHandle, setXHandle] = useState('')
  const [scanError, setScanError] = useState<string | null>(null)

  // Path B
  const [selectedTopics, setSelectedTopics] = useState<string[]>([])
  const [otherTopic, setOtherTopic] = useState('')
  const [selectedStyles, setSelectedStyles] = useState<string[]>([])
  const [selectedAudience, setSelectedAudience] = useState<string | null>(null)
  const [otherAudience, setOtherAudience] = useState('')
  const [voiceSelections, setVoiceSelections] = useState<VoiceSelections>({
    formality: null,
    length: null,
    type: null,
  })
  const [intakeError, setIntakeError] = useState<string | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [confirmLoading, setConfirmLoading] = useState(false)

  // Profile card
  const [profile, setProfile] = useState<DisplayProfile>(EMPTY_PROFILE)
  const [editingField, setEditingField] = useState<keyof DisplayProfile | null>(null)
  const [editValue, setEditValue] = useState('')

  const progress = STEP_PROGRESS[step]
  const showProgress = step !== 'welcome' && step !== 'transition'

  function toggleTopic(topic: string) {
    setSelectedTopics(prev => {
      if (prev.includes(topic)) return prev.filter(t => t !== topic)
      if (prev.length >= 2) return prev
      return [...prev, topic]
    })
  }

  function toggleStyle(style: string) {
    setSelectedStyles(prev => {
      if (prev.includes(style)) return prev.filter(s => s !== style)
      if (prev.length >= 2) return prev
      return [...prev, style]
    })
  }

  function startEditing(field: keyof DisplayProfile) {
    setEditingField(field)
    setEditValue(profile[field])
  }

  function saveEdit() {
    if (!editingField) return
    setProfile(prev => ({ ...prev, [editingField]: editValue }))
    setEditingField(null)
    setEditValue('')
  }

  async function handleScanProfile() {
    setScanError(null)
    setLoading(true)
    try {
      const res = await fetch('/api/onboarding/scan-x-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ x_handle: xHandle }),
      })
      const data = await res.json()
      if (!res.ok) {
        setScanError(data.error ?? 'Something went wrong. Please try again.')
        return
      }
      setProfile(toDisplayProfile(data as NicheProfileResponse))
      setStep('profile-card')
    } catch {
      setScanError('Could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleBuildProfile() {
    setIntakeError(null)
    setLoading(true)

    const topics = [
      ...selectedTopics,
      ...(otherTopic.trim() ? [otherTopic.trim()] : []),
    ]
    const targetFollower = selectedAudience ?? otherAudience.trim()

    try {
      const res = await fetch('/api/onboarding/process-intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topics,
          content_styles: selectedStyles,
          target_follower: targetFollower,
          voice_formal: voiceSelections.formality,
          voice_length: voiceSelections.length,
          voice_type: voiceSelections.type,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setIntakeError(data.error ?? 'Something went wrong. Please try again.')
        return
      }
      setProfile(toDisplayProfile(data as NicheProfileResponse))
      setStep('profile-card')
    } catch {
      setIntakeError('Could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirmProfile() {
    setConfirmError(null)
    setConfirmLoading(true)

    // Get the session token from the browser client (stored in localStorage)
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    const token = session?.access_token

    if (!token) {
      setConfirmError('Your session has expired. Please log in again.')
      setConfirmLoading(false)
      return
    }

    try {
      const res = await fetch('/api/onboarding/save-profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          primary_niche: profile.primary_niche,
          sub_niche: profile.sub_niche,
          content_angle: profile.content_angle,
          target_follower_description: profile.target_follower_description,
          voice_traits: profile.voice.split(' · '),
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        console.error('[save-profile] API error:', data)
        setConfirmError('Something went wrong saving your profile. Please try again.')
        setConfirmLoading(false)
        return
      }
    } catch (err) {
      console.error('[save-profile] Network error:', err)
      setConfirmError('Something went wrong saving your profile. Please try again.')
      setConfirmLoading(false)
      return
    }

    setStep('transition')
    await new Promise(resolve => setTimeout(resolve, 2000))
    router.push('/dashboard')
  }

  const voiceComplete =
    voiceSelections.formality !== null &&
    voiceSelections.length !== null &&
    voiceSelections.type !== null

  return (
    <div className="min-h-screen bg-[#0f0f0f] flex flex-col">
      {/* Progress bar */}
      {showProgress && (
        <div className="fixed top-0 left-0 right-0 h-1 bg-[#2a2a2a] z-50">
          <div
            className="h-full bg-[#7c3aed] transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <div className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-2xl">

          {/* ── Welcome ── */}
          {step === 'welcome' && (
            <div className="text-center space-y-8">
              <div className="space-y-4">
                <h1 className="text-4xl font-bold text-[#f5f5f5] leading-tight">
                  Let&apos;s build your presence on X.
                </h1>
                <p className="text-[#9ca3af] text-lg max-w-md mx-auto">
                  We&apos;ll set up your niche, find the right accounts to engage with, and get your feed ready in under 3 minutes.
                </p>
              </div>
              <button
                onClick={() => setStep('account-check')}
                className="inline-flex items-center px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-medium text-base rounded-lg transition-colors"
              >
                Let&apos;s go →
              </button>
            </div>
          )}

          {/* ── Account Check ── */}
          {step === 'account-check' && (
            <div className="space-y-8">
              <h2 className="text-3xl font-bold text-[#f5f5f5]">
                Do you have an active X account?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  onClick={() => setStep('path-a-handle')}
                  className="text-left p-6 bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl hover:border-[#7c3aed] hover:bg-[#7c3aed]/5 transition-colors group"
                >
                  <div className="font-semibold text-[#f5f5f5] text-lg mb-2">
                    Yes, I&apos;m active on X
                  </div>
                  <div className="text-[#9ca3af] text-sm">
                    We&apos;ll scan your profile and figure out your niche automatically.
                  </div>
                </button>
                <button
                  onClick={() => setStep('path-b-topics')}
                  className="text-left p-6 bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl hover:border-[#7c3aed] hover:bg-[#7c3aed]/5 transition-colors group"
                >
                  <div className="font-semibold text-[#f5f5f5] text-lg mb-2">
                    I&apos;m starting fresh
                  </div>
                  <div className="text-[#9ca3af] text-sm">
                    No problem. We&apos;ll build your niche profile from scratch.
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ── Path A — Handle ── */}
          {step === 'path-a-handle' && (
            <div className="space-y-8">
              <h2 className="text-3xl font-bold text-[#f5f5f5]">
                What&apos;s your X handle?
              </h2>
              <div className="space-y-3">
                <div className="flex items-center bg-[#1a1a1a] border border-[#2a2a2a] rounded-lg overflow-hidden focus-within:border-[#7c3aed] focus-within:ring-1 focus-within:ring-[#7c3aed] transition-colors">
                  <span className="px-4 py-3 text-[#9ca3af] font-medium border-r border-[#2a2a2a] select-none">
                    @
                  </span>
                  <input
                    type="text"
                    value={xHandle}
                    onChange={e => {
                      setXHandle(e.target.value.replace(/@/g, ''))
                      setScanError(null)
                    }}
                    placeholder="yourhandle"
                    autoFocus
                    className="flex-1 px-4 py-3 bg-transparent text-[#f5f5f5] placeholder-[#9ca3af] text-base focus:outline-none"
                  />
                </div>
                <p className="text-[#9ca3af] text-sm">
                  We only read your bio and public posts.
                </p>
                {scanError && <InlineError message={scanError} />}
              </div>
              <button
                onClick={handleScanProfile}
                disabled={!xHandle.trim() || loading}
                className="flex items-center gap-2.5 px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-base rounded-lg transition-colors"
              >
                {loading ? (
                  <>
                    <Spinner />
                    Reading your posts and figuring out your niche…
                  </>
                ) : (
                  'Scan my profile →'
                )}
              </button>
            </div>
          )}

          {/* ── Path B — Topics ── */}
          {step === 'path-b-topics' && (
            <div className="space-y-8">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold text-[#f5f5f5]">
                  What do you want to be known for on X?
                </h2>
                <p className="text-[#9ca3af]">Choose up to 2.</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {TOPICS.map(topic => {
                  const selected = selectedTopics.includes(topic)
                  return (
                    <button
                      key={topic}
                      onClick={() => toggleTopic(topic)}
                      className={`px-4 py-3 rounded-lg border text-sm font-medium text-left transition-colors ${
                        selected
                          ? 'border-[#7c3aed] bg-[#7c3aed]/10 text-[#f5f5f5]'
                          : 'border-[#2a2a2a] bg-[#1a1a1a] text-[#9ca3af] hover:border-[#7c3aed]/50 hover:text-[#f5f5f5]'
                      }`}
                    >
                      {topic}
                    </button>
                  )
                })}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-[#9ca3af]">
                  Other — type your topic
                </label>
                <input
                  type="text"
                  value={otherTopic}
                  onChange={e => setOtherTopic(e.target.value)}
                  placeholder="Your topic…"
                  className="w-full px-4 py-3 bg-[#1a1a1a] border border-[#2a2a2a] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed] transition-colors"
                />
              </div>
              <button
                onClick={() => setStep('path-b-style')}
                disabled={selectedTopics.length === 0 && !otherTopic.trim()}
                className="flex items-center px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-base rounded-lg transition-colors"
              >
                Next →
              </button>
            </div>
          )}

          {/* ── Path B — Content Style ── */}
          {step === 'path-b-style' && (
            <div className="space-y-8">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold text-[#f5f5f5]">
                  How would you describe your content style?
                </h2>
                <p className="text-[#9ca3af]">Choose up to 2.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {CONTENT_STYLES.map(style => {
                  const selected = selectedStyles.includes(style.label)
                  return (
                    <button
                      key={style.label}
                      onClick={() => toggleStyle(style.label)}
                      className={`p-4 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'border-[#7c3aed] bg-[#7c3aed]/10'
                          : 'border-[#2a2a2a] bg-[#1a1a1a] hover:border-[#7c3aed]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xl">{style.emoji}</span>
                        <span className="font-semibold text-sm text-[#f5f5f5]">
                          {style.label}
                        </span>
                      </div>
                      <div className="text-[#9ca3af] text-xs leading-relaxed">
                        {style.desc}
                      </div>
                    </button>
                  )
                })}
              </div>
              <button
                onClick={() => setStep('path-b-audience')}
                disabled={selectedStyles.length === 0}
                className="flex items-center px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-base rounded-lg transition-colors"
              >
                Next →
              </button>
            </div>
          )}

          {/* ── Path B — Audience ── */}
          {step === 'path-b-audience' && (
            <div className="space-y-8">
              <h2 className="text-3xl font-bold text-[#f5f5f5]">
                Who do you most want following you?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AUDIENCE_OPTIONS.map(option => {
                  const selected = selectedAudience === option
                  return (
                    <button
                      key={option}
                      onClick={() => {
                        setSelectedAudience(selected ? null : option)
                        if (!selected) setOtherAudience('')
                      }}
                      className={`p-4 rounded-xl border text-left text-sm transition-colors ${
                        selected
                          ? 'border-[#7c3aed] bg-[#7c3aed]/10 text-[#f5f5f5]'
                          : 'border-[#2a2a2a] bg-[#1a1a1a] text-[#9ca3af] hover:border-[#7c3aed]/50 hover:text-[#f5f5f5]'
                      }`}
                    >
                      {option}
                    </button>
                  )
                })}
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-[#9ca3af]">
                  Other — describe them
                </label>
                <input
                  type="text"
                  value={otherAudience}
                  onChange={e => {
                    setOtherAudience(e.target.value)
                    if (e.target.value) setSelectedAudience(null)
                  }}
                  placeholder="Describe your ideal follower…"
                  className="w-full px-4 py-3 bg-[#1a1a1a] border border-[#2a2a2a] rounded-lg text-[#f5f5f5] placeholder-[#9ca3af] text-sm focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed] transition-colors"
                />
              </div>
              <button
                onClick={() => setStep('path-b-voice')}
                disabled={!selectedAudience && !otherAudience.trim()}
                className="flex items-center px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-base rounded-lg transition-colors"
              >
                Next →
              </button>
            </div>
          )}

          {/* ── Path B — Voice ── */}
          {step === 'path-b-voice' && (
            <div className="space-y-8">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold text-[#f5f5f5]">
                  How do you naturally write?
                </h2>
                <p className="text-[#9ca3af]">Pick one from each pair.</p>
              </div>
              <div className="space-y-4">
                {VOICE_PAIRS.map(pair => (
                  <div key={pair.key} className="grid grid-cols-2 gap-3">
                    {pair.options.map(option => {
                      const selected = voiceSelections[pair.key] === option
                      return (
                        <button
                          key={option}
                          onClick={() =>
                            setVoiceSelections(prev => ({ ...prev, [pair.key]: option }))
                          }
                          className={`px-5 py-3.5 rounded-xl border font-medium text-sm transition-colors ${
                            selected
                              ? 'border-[#7c3aed] bg-[#7c3aed]/10 text-[#f5f5f5]'
                              : 'border-[#2a2a2a] bg-[#1a1a1a] text-[#9ca3af] hover:border-[#7c3aed]/50 hover:text-[#f5f5f5]'
                          }`}
                        >
                          {option}
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
              {intakeError && <InlineError message={intakeError} />}
              <button
                onClick={handleBuildProfile}
                disabled={!voiceComplete || loading}
                className="flex items-center gap-2.5 px-6 py-3 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-base rounded-lg transition-colors"
              >
                {loading ? (
                  <>
                    <Spinner />
                    Building your niche profile…
                  </>
                ) : (
                  'Build my profile →'
                )}
              </button>
            </div>
          )}

          {/* ── Profile Card Review ── */}
          {step === 'profile-card' && (
            <div className="space-y-8">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold text-[#f5f5f5]">
                  Here&apos;s your NichePresence profile.
                </h2>
                <p className="text-[#9ca3af]">
                  This is how we&apos;ll find your role models and write your comments. Edit anything that feels off.
                </p>
              </div>
              <div className="bg-[#1a1a1a] border border-[#2a2a2a] rounded-xl overflow-hidden">
                {PROFILE_FIELDS.map((field, i) => (
                  <div
                    key={field.key}
                    className={`px-6 py-4 ${
                      i < PROFILE_FIELDS.length - 1 ? 'border-b border-[#2a2a2a]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className="text-sm">{field.icon}</span>
                          <span className="text-xs font-medium text-[#9ca3af] uppercase tracking-wide">
                            {field.label}
                          </span>
                        </div>
                        {editingField === field.key ? (
                          <div className="flex items-center gap-2 mt-1">
                            <input
                              type="text"
                              value={editValue}
                              onChange={e => setEditValue(e.target.value)}
                              autoFocus
                              onKeyDown={e => {
                                if (e.key === 'Enter') saveEdit()
                                if (e.key === 'Escape') setEditingField(null)
                              }}
                              className="flex-1 px-3 py-1.5 bg-[#0f0f0f] border border-[#7c3aed] rounded-lg text-[#f5f5f5] text-sm focus:outline-none focus:ring-1 focus:ring-[#7c3aed]"
                            />
                            <button
                              onClick={saveEdit}
                              className="flex-shrink-0 w-8 h-8 flex items-center justify-center bg-[#7c3aed] hover:bg-[#6d28d9] rounded-lg text-white text-sm font-bold transition-colors"
                            >
                              ✓
                            </button>
                          </div>
                        ) : (
                          <p className="text-[#f5f5f5] text-sm leading-relaxed">
                            {profile[field.key]}
                          </p>
                        )}
                      </div>
                      {editingField !== field.key && (
                        <button
                          onClick={() => startEditing(field.key)}
                          className="flex-shrink-0 mt-1 text-[#9ca3af] hover:text-[#f5f5f5] transition-colors p-1 rounded"
                          aria-label={`Edit ${field.label}`}
                        >
                          <PencilIcon />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {confirmError && <InlineError message={confirmError} />}
              <button
                onClick={handleConfirmProfile}
                disabled={confirmLoading}
                className="w-full py-3 bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-base rounded-lg transition-colors"
              >
                {confirmLoading ? (
                  <span className="flex items-center justify-center gap-2.5">
                    <Spinner />
                    Saving your profile…
                  </span>
                ) : (
                  'This looks right — let\'s find my role models →'
                )}
              </button>
            </div>
          )}

          {/* ── Transition ── */}
          {step === 'transition' && (
            <div className="text-center">
              <p className="text-[#9ca3af] text-lg">Setting up your NichePresence…</p>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
