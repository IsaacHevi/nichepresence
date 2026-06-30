import { readFileSync } from 'fs'
import { resolve } from 'path'

// Load .env.local without requiring the dotenv package
try {
  const lines = readFileSync(resolve(process.cwd(), '.env.local'), 'utf-8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const value = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '')
    if (key && !(key in process.env)) process.env[key] = value
  }
} catch {
  // .env.local not found — rely on process.env
}

import { createClient } from '@supabase/supabase-js'
import { NICHE_TAXONOMY } from '../lib/niche-taxonomy'
import { SOURCE_LISTS } from './source-lists-data'

// ── Types ──────────────────────────────────────────────────────────────────

interface NicheTag {
  niche_key: string
  table: string
  sub_niche: string
}

interface Member {
  userName: string
  name: string
  followers: number
  following: number
  bio: string
  profile_image_url: string
}

interface ListGroup {
  list_id: string
  niche_tags: NicheTag[]
}

interface TableStats {
  inserts: number
  updates: number
}

// ── Config ─────────────────────────────────────────────────────────────────

const TWITTER_BASE = 'https://api.twitterapi.io'
const MIN_FOLLOWERS = 100
const DELAY_MS = 300

// ── Helpers ────────────────────────────────────────────────────────────────

function extractListId(url: string): string | null {
  const match = url.match(/\/lists\/(\d+)/)
  return match ? match[1] : null
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchListMembers(listId: string, apiKey: string): Promise<Member[]> {
  const members: Member[] = []
  let cursor: string | null = null

  do {
    const url = new URL(`${TWITTER_BASE}/twitter/list/members`)
    url.searchParams.set('list_id', listId)
    if (cursor) url.searchParams.set('cursor', cursor)

    const res = await fetch(url.toString(), {
      headers: { 'x-api-key': apiKey },
    })

    if (!res.ok) {
      const body = await res.text()
      throw new Error(`HTTP ${res.status} ${res.statusText} — ${body}`)
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const batch: any[] = data?.members ?? data?.data?.members ?? []

    for (const m of batch) {
      const userName: string = (m.userName ?? m.screen_name ?? '').trim()
      if (!userName) continue
      members.push({
        userName: userName.toLowerCase(),
        name: m.name ?? '',
        followers: Number(m.followers ?? m.followers_count ?? 0),
        following: Number(m.following ?? m.friends_count ?? 0),
        bio: m.description ?? '',
        profile_image_url: m.profilePicture ?? m.profile_image_url_https ?? '',
      })
    }

    const nextCursor = data?.next_cursor ?? data?.data?.next_cursor ?? null
    const hasNext = data?.has_next_page ?? data?.data?.has_next_page
    cursor = hasNext === false ? null : nextCursor
  } while (cursor)

  return members
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function upsertAccount(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  table: string,
  member: Member,
  subNiches: string[],
  listId: string,
  tableStats: Record<string, TableStats>
): Promise<void> {
  if (!tableStats[table]) tableStats[table] = { inserts: 0, updates: 0 }

  const { data: existing, error: selectError } = await supabase
    .from(table)
    .select('id, sub_niches, source_list_ids')
    .eq('x_handle', member.userName)
    .maybeSingle()

  if (selectError) {
    console.error(`  [${table}] Select error for @${member.userName}:`, selectError.message)
    return
  }

  if (existing) {
    const mergedSubNiches = Array.from(new Set([...(existing.sub_niches ?? []), ...subNiches]))
    const mergedListIds = Array.from(new Set([...(existing.source_list_ids ?? []), listId]))

    const { error: updateError } = await supabase
      .from(table)
      .update({
        display_name: member.name,
        follower_count: member.followers,
        following_count: member.following,
        bio: member.bio,
        profile_image_url: member.profile_image_url,
        sub_niches: mergedSubNiches,
        source_list_ids: mergedListIds,
        last_updated: new Date().toISOString(),
      })
      .eq('x_handle', member.userName)

    if (updateError) {
      console.error(`  [${table}] Update error for @${member.userName}:`, updateError.message)
      return
    }

    tableStats[table].updates++
  } else {
    const { error: insertError } = await supabase
      .from(table)
      .insert({
        x_handle: member.userName,
        display_name: member.name,
        follower_count: member.followers,
        following_count: member.following,
        bio: member.bio,
        profile_image_url: member.profile_image_url,
        sub_niches: subNiches,
        source_list_ids: [listId],
        last_updated: new Date().toISOString(),
      })

    if (insertError) {
      console.error(`  [${table}] Insert error for @${member.userName}:`, insertError.message)
      return
    }

    tableStats[table].inserts++
  }
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  // Validate environment
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const twitterApiKey = process.env.TWITTER_API_KEY

  if (!supabaseUrl || !serviceRoleKey || !twitterApiKey) {
    console.error('Missing required env vars. Check NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TWITTER_API_KEY in .env.local')
    process.exit(1)
  }

  if (SOURCE_LISTS.length === 0) {
    console.error('SOURCE_LISTS is empty.')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey)

  // Validate niche keys against NICHE_TAXONOMY
  const validNicheKeys = new Set(Object.keys(NICHE_TAXONOMY))
  const invalidEntries = SOURCE_LISTS.filter(e => !validNicheKeys.has(e.niche_key))
  if (invalidEntries.length > 0) {
    console.error('Invalid niche_key values found:')
    for (const e of invalidEntries) {
      console.error(`  "${e.niche_key}" (sub_niche: "${e.sub_niche}")`)
    }
    console.error(`Valid keys: ${Array.from(validNicheKeys).join(', ')}`)
    process.exit(1)
  }

  // Flatten SOURCE_LISTS into (list_id → NicheTag[]) groups, deduplicating list IDs globally
  const listGroupMap = new Map<string, ListGroup>()
  let invalidUrls = 0

  for (const entry of SOURCE_LISTS) {
    for (const url of entry.list_urls) {
      const listId = extractListId(url)
      if (!listId) {
        console.warn(`Could not extract list ID from URL: ${url}`)
        invalidUrls++
        continue
      }
      const tag: NicheTag = { niche_key: entry.niche_key, table: entry.table, sub_niche: entry.sub_niche }
      const existing = listGroupMap.get(listId)
      if (existing) {
        const alreadyTagged = existing.niche_tags.some(
          t => t.table === tag.table && t.sub_niche === tag.sub_niche
        )
        if (!alreadyTagged) {
          existing.niche_tags.push(tag)
        }
      } else {
        listGroupMap.set(listId, { list_id: listId, niche_tags: [tag] })
      }
    }
  }

  const listGroups = Array.from(listGroupMap.values())

  console.log('─'.repeat(60))
  console.log(`NichePresence — Role Model Ingest`)
  console.log('─'.repeat(60))
  const totalUrlCount = SOURCE_LISTS.reduce((sum, e) => sum + e.list_urls.length, 0)
  console.log(`SOURCE_LISTS entries    : ${SOURCE_LISTS.length}`)
  console.log(`Total list URLs         : ${totalUrlCount}`)
  console.log(`Invalid URLs skipped    : ${invalidUrls}`)
  console.log(`Unique lists to fetch   : ${listGroups.length}`)
  console.log('─'.repeat(60))

  const tableStats: Record<string, TableStats> = {}
  let totalMembersProcessed = 0
  let totalMembersSkipped = 0
  let listsSucceeded = 0
  let listsFailed = 0

  for (let i = 0; i < listGroups.length; i++) {
    const group = listGroups[i]
    const nicheLabels = group.niche_tags
      .map(t => `${t.niche_key} / ${t.sub_niche}`)
      .join(', ')

    console.log(`\n[${i + 1}/${listGroups.length}] List ${group.list_id}`)
    console.log(`  Tagged as: ${nicheLabels}`)

    try {
      const members = await fetchListMembers(group.list_id, twitterApiKey)
      console.log(`  Members found: ${members.length}`)

      const qualified = members.filter(m => m.followers >= MIN_FOLLOWERS)
      const skipped = members.length - qualified.length
      console.log(`  Skipped (< ${MIN_FOLLOWERS} followers): ${skipped}`)
      console.log(`  Processing: ${qualified.length}`)

      totalMembersSkipped += skipped

      // Group niche_tags by table so each account is upserted into each table once,
      // with all sub_niches for that table collected together
      const byTable = new Map<string, string[]>()
      for (const tag of group.niche_tags) {
        const existing = byTable.get(tag.table) ?? []
        if (!existing.includes(tag.sub_niche)) existing.push(tag.sub_niche)
        byTable.set(tag.table, existing)
      }

      for (const member of qualified) {
        for (const [table, subNiches] of byTable.entries()) {
          await upsertAccount(supabase, table, member, subNiches, group.list_id, tableStats)
        }
        totalMembersProcessed++
      }

      // Log running totals per table touched by this list
      for (const table of byTable.keys()) {
        const stats = tableStats[table]
        if (stats) {
          console.log(`  → ${table}: ${stats.inserts} inserts, ${stats.updates} updates (running total)`)
        }
      }

      listsSucceeded++
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`  FAILED: ${message}`)
      listsFailed++
    }

    if (i < listGroups.length - 1) {
      await sleep(DELAY_MS)
    }
  }

  // Summary
  console.log('\n' + '─'.repeat(60))
  console.log('SUMMARY')
  console.log('─'.repeat(60))
  console.log(`Lists processed successfully : ${listsSucceeded}`)
  console.log(`Lists failed                 : ${listsFailed}`)
  console.log(`Total members processed      : ${totalMembersProcessed}`)
  console.log(`Total members skipped        : ${totalMembersSkipped} (< ${MIN_FOLLOWERS} followers)`)
  console.log('')
  console.log('Accounts per niche table:')

  for (const [table, stats] of Object.entries(tableStats)) {
    const total = stats.inserts + stats.updates
    console.log(`  ${table}: ${total} total (${stats.inserts} new, ${stats.updates} updated)`)
  }

  console.log('─'.repeat(60))
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
