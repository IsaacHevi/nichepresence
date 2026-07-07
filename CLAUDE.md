# CLAUDE.md — NichePresence Project Intelligence File

This file is the single source of truth for Claude Code when working on this project.
Read this entire file before writing any code, suggesting any architecture, or making
any decisions. Every section is intentional.

---

## What Is NichePresence

NichePresence is a micro-SaaS tool — a smart engagement co-pilot for X (formerly Twitter)
creators who want to grow their audience through strategic commenting.

The core problem it solves: growing on X through engagement is proven to work, but it is
slow, manual, and mentally draining. Users have to find the right accounts, monitor their
posts every day, and write comments good enough to earn profile visits. Most people either
give up or write lazy, generic comments that get ignored.

NichePresence handles the research and drafting. The user handles the human touch and
hits post manually. This is not an automation tool. It is a co-pilot.

---

## The Five Core Features

### 1. Niche Profiling
Scans the user's X account (no OAuth needed — public data only, using their handle) or
conducts a structured intake interview if they prefer, to identify:
- Primary niche
- Sub-niche
- Content angle (educator, builder-in-public, contrarian, curator, etc.)
- Target follower description
- Voice traits (how they write — tone, sentence length, humor, formality)

The output is a Niche Profile Card stored as JSONB in the database. This card is the
operating context for every other AI feature in the product. Every Claude API call
references it.

### 2. Role Model Discovery
Role model discovery is powered entirely by NichePresence's internal Supabase database.
TwitterAPI.io is NOT used for discovery or scoring. The only TwitterAPI.io call in the
role model flow is in the manual-add route to verify that a user-entered handle exists.

Finds X accounts that are the right size for the user to get noticed — not so big the
user's comment disappears, not so small the audience isn't worth engaging. Criteria:
- Follower count: 3,000 to 200,000
- Posting frequency: active (3+ posts per week)
- Engagement rate: above 1%
- Niche relevance: scored by Claude against the user's Niche Profile Card

Users can accept, reject, or manually add role model accounts. Cap is 15 confirmed
role models per user.

### 3. Post Feed
Aggregates the latest high-engagement posts (under 24 hours old) from the user's
confirmed role model accounts plus niche keyword searches. Posts are scored by
engagement velocity (likes + replies weighted by recency) and ranked before display.
The user sees a curated feed of 15 posts per refresh — not a raw firehose.

### 4. Comment Generation
For each post in the feed, generates 3 comment options:
- **Insight** — adds a specific idea, data point, or nuance the original author missed
- **Experience** — a short personal angle or result that validates or complicates what was said
- **Contrast** — respectfully challenges one assumption in the post to deepen conversation

All comments are generated using the user's Niche Profile Card and a voice profile
extracted from their recent tweets, so they sound like the actual user — not generic AI.

### 5. Human Review (Non-Negotiable UX Principle)
The tool never posts anything automatically. Users always read, optionally edit, and
manually copy-paste to post on X. This is a core product philosophy and a key
differentiator from bots and automation tools. Never suggest auto-posting features.

---

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Framework | Next.js 14 (App Router) | Full-stack in one codebase, API routes + UI together |
| Language | TypeScript | Type safety reduces bugs |
| Styling | Tailwind CSS | Fast, consistent UI without custom CSS files |
| Database | Supabase (PostgreSQL) | Free tier, built-in auth, visual dashboard, JSONB support |
| Auth | Supabase Auth (email + password) | Built into Supabase, no extra library needed |
| X Data | TwitterAPI.io | 75+ endpoints, $0.15 per 1K tweets, 99.99% uptime, no OAuth required |
| AI | Anthropic API (claude-sonnet-4-6) | Niche profiling, role model scoring, comment generation |
| Deployment | Vercel | Free tier, seamless Next.js integration, environment variable management |
| Payments | Paddle | Merchant of Record |

---

## Project File Structure

```
nichepresence/
├── app/
│   ├── (auth)/
│   │   ├── login/
│   │   │   └── page.tsx
│   │   └── signup/
│   │       └── page.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx              # Sidebar nav wrapper
│   │   ├── dashboard/
│   │   │   └── page.tsx            # Main post feed
│   │   ├── role-models/
│   │   │   └── page.tsx            # Role model management
│   │   └── settings/
│   │       └── page.tsx            # Niche profile + account settings
│   ├── onboarding/
│   │   └── page.tsx                # Multi-step onboarding flow
│   ├── api/
│   │   ├── onboarding/
│   │   │   ├── scan-x-profile/
│   │   │   │   └── route.ts        # Scan public X profile via TwitterAPI.io
│   │   │   └── process-intake/
│   │   │       └── route.ts        # Process manual onboarding form
│   │   ├── role-models/
│   │   │   └── discover/
│   │   │       └── route.ts        # Find and score suggested role models
│   │   ├── feed/
│   │   │   └── refresh/
│   │   │       └── route.ts        # Fetch and score latest posts
│   │   ├── comments/
│   │      └── generate/
│   │          └── route.ts        # Generate 3 comment options per post
│   │   
│   │       
│   │      
│   │      
│   │          
│   ├── layout.tsx                  # Root layout
│   └── page.tsx                    # Landing/home page
├── components/
│   ├── ui/                         # Reusable UI primitives (buttons, cards, inputs)
│   ├── onboarding/                 # Onboarding step components
│   ├── feed/                       # Post card, feed list, refresh button
│   ├── comments/                   # Comment card, rating buttons, copy button
│   └── role-models/                # Role model card, suggestion card
├── lib/
│   ├── supabase/
│   │   ├── client.ts               # Browser-side Supabase client
│   │   └── server.ts               # Server-side Supabase client
│   ├── twitter.ts                  # TwitterAPI.io wrapper functions
│   ├── anthropic.ts                # Anthropic API wrapper functions
│                  
├── types/
│   └── index.ts                    # Shared TypeScript types for the whole project
├── middleware.ts                   # Auth guard — redirects to onboarding or login
├── .env.local                      # Environment variables (never commit this)
├── CLAUDE.md                       # This file
└── package.json
```

---

## Database Schema

All tables use UUID primary keys. Row Level Security (RLS) is enabled on every table.
Users can only read and write their own data unless otherwise noted.

### profiles
```sql
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  x_handle TEXT,
  niche_profile JSONB,           -- The Niche Profile Card object
  onboarding_complete BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

The `niche_profile` JSONB shape:
```json
{
  "primary_niche": "string",
  "sub_niche": "string",
  "content_angle": "string",
  "target_follower_description": "string",
  "voice_traits": ["string", "string", "string"]
}
```

### role_models
```sql
CREATE TABLE role_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  display_name TEXT,
  follower_count INTEGER,
  relevance_score INTEGER,       -- 1-10, set by Claude during discovery
  added_at TIMESTAMPTZ DEFAULT NOW()
);
```

### suggested_role_models
```sql
CREATE TABLE suggested_role_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  x_handle TEXT NOT NULL,
  display_name TEXT,
  follower_count INTEGER,
  relevance_score INTEGER,
  reason TEXT,                   -- One sentence from Claude explaining why
  status TEXT DEFAULT 'pending', -- pending | accepted | rejected
  suggested_at TIMESTAMPTZ DEFAULT NOW()
);
```

### posts
```sql
CREATE TABLE posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fetched_for_user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  x_post_id TEXT NOT NULL,
  author_handle TEXT NOT NULL,
  author_display_name TEXT,
  content TEXT NOT NULL,
  like_count INTEGER DEFAULT 0,
  reply_count INTEGER DEFAULT 0,
  posted_at TIMESTAMPTZ,
  fetched_at TIMESTAMPTZ DEFAULT NOW(),
  relevance_score INTEGER,       -- Engagement velocity score
  UNIQUE(fetched_for_user_id, x_post_id)  -- Prevent duplicate posts per user
);
```

### generated_comments
```sql
CREATE TABLE generated_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  post_id UUID REFERENCES posts(id) ON DELETE CASCADE,
  comment_text TEXT NOT NULL,
  comment_type TEXT NOT NULL,    -- insight | experience | contrast
  was_used BOOLEAN DEFAULT FALSE,
  rating INTEGER,                -- 1 = thumbs up, -1 = thumbs down, NULL = unrated
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### subscriptions
```sql
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  customer_id TEXT,
  subscription_id TEXT,
  plan TEXT DEFAULT 'free',      -- free | pro
  status TEXT,                   -- active | canceled | past_due
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## Environment Variables

These must exist in `.env.local` for local development and in Vercel's dashboard for
production. Never hardcode any of these values in source files.

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
TWITTER_API_KEY=
ANTHROPIC_API_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

---

## API Integrations

### TwitterAPI.io

Base URL: `https://api.twitterapi.io`
Auth header: `x-api-key: ${process.env.TWITTER_API_KEY}`
All calls are made server-side only — never expose the API key to the browser.

Key endpoints used:
- `GET /twitter/user/info?userName={handle}` — fetch a user's profile and bio
- `GET /twitter/user/tweets?userName={handle}&sinceTime={unix_timestamp}` — fetch recent tweets
- `GET /twitter/tweet/advanced_search?query={query}&queryType=Latest` — keyword search

Important usage rules:
- Always use `sinceTime` set to 24 hours ago when fetching role model posts
- Always filter out retweets (`is_retweet: true`) and replies (`is_reply: true`)
- Cache fetched posts in the `posts` table — never fetch the same post twice for the same user
- Use `since_id` when available to only pull new content on subsequent fetches
- Batch users with overlapping role models: if multiple users follow the same account,
  fetch once and write to all relevant users' feeds

#### Critical Bug Fixes and Verified Field Names
These bugs were discovered and fixed during Phase 3 development. Never reintroduce them.

**1. Never use min_faves in search queries**

The `min_faves:` and `min_retweets:` operators are unreliable with TwitterAPI.io's advanced search endpoint and silently filter out most results. All search queries must end with `lang:en -is:retweet` only. No engagement filters.

**2. Tweet object field names are camelCase**

TwitterAPI.io uses camelCase on all tweet fields. The correct names are:

- `tweet.createdAt` — not `tweet.created_at`
- `tweet.likeCount` — not `tweet.favorite_count`
- `tweet.replyCount` — not `tweet.reply_count`
- `tweet.retweetCount` — not `tweet.retweet_count`
- `tweet.isReply` — not `tweet.in_reply_to_user_id`

**3. tweet.author.followers is unreliable in search results**

When authors are embedded in search result tweet objects, their `followers` field returns 0 or missing for most accounts. Never use `tweet.author.followers` from search results to filter by follower count. Always fetch real follower counts from `/twitter/user/info` separately.

**4. /user/info response structure**

The correct way to read a user profile from `/twitter/user/info` is:
```typescript
const user = data?.data
```
NOT `data?.data?.user` — there is no `.user` key inside `data.data`. The user object IS `data.data` directly. Getting this wrong causes every profile lookup to return null silently.

**5. Batch /user/info calls — never use Promise.all for more than 5**

Firing more than 5 simultaneous `/user/info` calls triggers rate limiting and causes silent failures. Always batch in groups of 5 with a 300ms delay between batches.

**6. The manual add route has the same /user/info structure**

`add-manual/route.ts` reads the user profile the same way. Must use `data?.data` not `data?.data?.user` or every manual add returns 'Account not found' regardless of whether the account exists.

**7. Database schema must match CLAUDE.md exactly**

When new columns are added to the schema in CLAUDE.md, always run the corresponding `ALTER TABLE` SQL in the Supabase SQL Editor immediately. Columns defined in CLAUDE.md but not run in Supabase cause silent insert failures. Required columns that have been confirmed present: `relevance_score` and `posts_per_week` on both `role_models` and `suggested_role_models` tables.

### Anthropic API

Model: `claude-sonnet-4-6` — use this model for all calls. Do not substitute.
All calls are made server-side only.

The three AI tasks and their expected response formats:

**1. Niche Profiling** (onboarding scan or intake)
Returns JSON:
```json
{
  "primary_niche": "string",
  "sub_niche": "string",
  "content_angle": "string",
  "target_follower_description": "string",
  "voice_traits": ["string", "string", "string"]
}
```

**2. Role Model Scoring** (during discovery)
Returns JSON array:
```json
[
  {
    "x_handle": "string",
    "relevance_score": 8,
    "reason": "One sentence explanation"
  }
]
```

**3. Comment Generation**
Returns JSON array of exactly 3 objects:
```json
[
  { "type": "insight", "text": "string" },
  { "type": "experience", "text": "string" },
  { "type": "contrast", "text": "string" }
]
```

All Anthropic API calls must:
- Include the user's full Niche Profile Card in the system prompt context
- Specify `response_format` or instruct the model explicitly to return only valid JSON
  with no preamble, no markdown code fences, no explanation
- Wrap the JSON parse in a try/catch — if parsing fails, return a clear error to the
  caller rather than crashing silently

---

## Core System Prompts

These are the exact prompts to use. Do not paraphrase or simplify them — they are
tuned for quality output.

### Niche Profiling Prompt (used in both onboarding routes)

```
You are an expert at identifying personal brand niches on X (formerly Twitter).

Analyse the provided content and return a JSON object describing this creator's brand.

Return ONLY valid JSON. No explanation, no preamble, no markdown code fences.

Required fields:
- primary_niche: The broad category they operate in (e.g. "SaaS / Indie Hacking")
- sub_niche: The specific angle within that category (e.g. "Solo founders building in public")
- content_angle: How they position their content — one of: Educator, Builder in Public,
  Contrarian, Curator, Case Study Sharer, Opinion Leader
- target_follower_description: 2 sentences describing who would follow and benefit from
  this creator's content
- voice_traits: Array of exactly 3 strings describing their writing style
  (e.g. "Conversational and direct", "Uses specific numbers and data", "Short punchy sentences")
```

### Comment Generation Prompt

```
You are ghostwriting X (Twitter) comments for a specific creator. Your job is to sound
exactly like them — not generic, not like AI.

WHO THEY ARE:
Niche: {primary_niche} / {sub_niche}
Content angle: {content_angle}
Voice traits: {voice_traits joined with ", "}
Target audience: {target_follower_description}

THE POST THEY ARE REPLYING TO:
Author handle: @{author_handle}
Post content: {post_content}

GENERATE EXACTLY 3 COMMENTS with these types:

1. INSIGHT — Adds a specific idea, data point, or nuance the author did not mention.
   Must be original and substantive. Not a summary of what they said.

2. EXPERIENCE — A short personal angle, result, or observation that validates or
   complicates the post. Sounds like it comes from lived experience, not theory.

3. CONTRAST — Respectfully challenges one assumption in the post to deepen the
   conversation. Intellectually curious, not argumentative. Does not attack the author.

MANDATORY RULES — violating any of these makes the output unusable:
- Never open with: Great point, Totally agree, This is so true, Love this, Amazing,
  Exactly, 100%, or any compliment or affirmation opener
- No em dashes (—) anywhere in the output
- No bullet points inside comments
- Write like a sharp human, not an essay — natural cadence, no corporate language
- Maximum 2 sentences for Insight and Contrast
- Maximum 3 sentences for Experience
- Reference a specific word, phrase, or claim from the post to show you read it
- Include a concrete detail (number, name, example) wherever possible

Return ONLY a valid JSON array of exactly 3 objects.
Each object: { "type": "insight" | "experience" | "contrast", "text": "string" }
No explanation, no preamble, no markdown code fences.
```

---

## Engagement Velocity Scoring Formula

Used to rank posts in the feed. Calculate this for every post before saving:

```typescript
function calculateEngagementVelocity(post: {
  like_count: number;
  reply_count: number;
  posted_at: Date;
}): number {
  const hoursAgo = (Date.now() - post.posted_at.getTime()) / (1000 * 60 * 60);
  const hoursElapsed = Math.max(hoursAgo, 0.5); // Minimum 30 minutes to avoid division issues
  const weightedEngagement = post.like_count + post.reply_count * 2;
  return weightedEngagement / hoursElapsed;
}
```

Higher score = more engagement per hour = shows up higher in the feed.

---

## Auth and Routing Logic

### Middleware behaviour (middleware.ts)

- If user is not logged in and tries to access `/dashboard/*` → redirect to `/login`
- If user is logged in but `onboarding_complete` is false → redirect to `/onboarding`
- If user is logged in and `onboarding_complete` is true → allow access to `/dashboard/*`
- Public routes (no auth required): `/`, `/login`, `/signup`

### After signup
Automatically create a row in the `profiles` table with the user's id and email.
Use a Supabase database trigger or handle this in the signup API route.
Do not rely on the user to create their own profile row.

---

## Subscription and Paywall Logic

### Plans

| Feature | Free | Pro ($19/month) |
|---|---|---|
| Comment generations | 10 per month | Unlimited |
| Role model accounts | Up to 5 | Up to 15 |
| Feed refresh | Once per day | Up to 6 times per day |
| Onboarding + niche profiling | Included | Included |

### Checking plan status
Always check subscription status server-side in API routes — never trust the client.
Pull the user's plan from the `subscriptions` table using their `user_id` from the
Supabase session. If no subscription row exists, treat them as a free user.

### Usage tracking
Track comment generation count in a `monthly_usage` column on the `subscriptions` table
or in a separate `usage_logs` table. Reset count at the start of each billing period.

---

## UI and Design Principles

### Aesthetic direction
Clean, minimal, and focused. Dark mode preferred as the default. Think: a tool a
developer would actually want to open every day — no clutter, no distracting animations,
no unnecessary UI elements. Every element on screen should earn its place.

### Colour palette
- Background: `#0f0f0f` (near black)
- Card surfaces: `#1a1a1a`
- Borders: `#2a2a2a`
- Primary accent: `#7c3aed` (violet — use for CTAs and active states)
- Text primary: `#f5f5f5`
- Text muted: `#9ca3af`
- Success: `#10b981`
- Destructive: `#ef4444`

### Component behaviour rules
- All buttons must have a loading state when triggering async operations
- All API errors must show a human-readable error message to the user — never show
  raw error objects or stack traces in the UI
- Empty states must be helpful — explain what to do next, not just "nothing here"
- The feed, role models list, and comment cards must all work correctly on mobile
- Sidebar collapses to bottom navigation on screens below 768px wide

### Comment card behaviour
Each generated comment card must show:
1. Type label (Insight / Experience / Contrast) as a small badge
2. Comment text — rendered as plain text, no markdown
3. Copy button — copies text to clipboard, changes to "Copied!" for 2 seconds
4. Thumbs up / thumbs down buttons — saves rating to `generated_comments` table
5. Edit toggle — makes the text editable inline without leaving the page

---

## Critical Rules — Read Before Every Build Task

**Never auto-post.** This product does not post to X on behalf of users. Ever.
Do not build, suggest, or scaffold any feature that sends content to X automatically.

**Never expose API keys to the browser.** All calls to TwitterAPI.io and the Anthropic
API go through Next.js API routes (`/api/*`). The browser never calls these services
directly. The `TWITTER_API_KEY` and `ANTHROPIC_API_KEY` environment variables must
never appear in any file prefixed with `NEXT_PUBLIC_`.

**Always use the server-side Supabase client for API routes.** Use the browser client
only in client components that need real-time state. The service role key
(`SUPABASE_SERVICE_ROLE_KEY`) is only used in server contexts where RLS needs to be
bypassed intentionally (e.g. creating a profile row after signup).

**Parse all AI responses defensively.** Claude API responses should always be wrapped
in try/catch. If the JSON parse fails, log the raw response and return a 500 error
with a user-friendly message. Do not let a malformed AI response crash the app.

**Deduplicate posts before saving.** The unique constraint on `(fetched_for_user_id,
x_post_id)` in the posts table will throw on duplicates. Use Supabase's `upsert` with
`onConflict` set to ignore when inserting posts.

**Validate X handles before API calls.** Strip the `@` symbol if present and trim
whitespace before passing handles to TwitterAPI.io. A bad handle should show a
friendly validation message, not a 400 error from the external API.

**Keep TwitterAPI.io costs low.** Every call costs money. Follow these rules:
- Check the local database before fetching from TwitterAPI.io
- Use `sinceTime` so you only fetch new posts, not the full timeline every time
- Never make TwitterAPI.io calls inside loops without batching logic
- During UI development, use mock data — only call the real API when testing logic

---

## Build Phase Reference

The product is built in this sequence. Do not skip phases or build out of order.

| Phase | What Gets Built | Key Test |
|---|---|---|
| 0 | Dev environment, project scaffold, Vercel deploy | Blank app live on Vercel URL |
| 1 | Supabase auth — signup, login, logout | New user appears in Supabase Auth dashboard |
| 2 | Onboarding flow — both paths, niche profile generation | Profile Card saved to database |
| 3 | Role model discovery — suggestions, accept/reject | Role models saved, relevant to niche |
| 4 | Post feed — fetch, score, display | Fresh posts from role models visible |
| 5 | Comment generation — 3 types, voice-matched | Comments sound human, not generic |
| 6 | Dashboard polish — navigation, settings, mobile | App works on phone, settings saves |
| 7 | Paddle payments — checkout, webhook, paywall | Test card completes, plan upgrades |
| 8 | Launch | Full flow works end to end for a new user |

Current phase: **Phase 3 — Role model discovery rebuilt on internal database. Discovery
uses no external API calls. Manual add still verifies handles via TwitterAPI.io.**

Update this line as each phase is completed.

---

## What This Product Is Not

- Not a bot or automation tool — users always post manually
- Not a scheduling tool — there is no post queue or calendar
- Not a follower/follow-back tool — growth is through genuine commenting
- Not a multi-platform tool — X only, intentionally
- Not an analytics dashboard — the focus is action, not data

If a feature request contradicts any of the above, flag it before building.

---

## Glossary

**Niche Profile Card** — The JSON object stored in `profiles.niche_profile` that
describes a user's brand, angle, voice, and target audience. Referenced in every AI call.

**Role Model** — A confirmed X account the user wants to monitor and engage with.
Stored in the `role_models` table.

**Engagement Velocity** — A score calculated from likes, replies, and post age that
determines where a post ranks in the feed. Not raw like count.

**Voice Profile** — The writing style extracted from a user's own recent tweets.
Used to make generated comments sound like the user, not like AI.

**Comment Types** — The three comment archetypes: Insight (adds something new),
Experience (personal angle), Contrast (respectful pushback).
