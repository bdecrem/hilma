// POST /api/calm/score: the Calm Filter extension sends the posts it has not scored yet,
// this returns a verdict for each. The key is shared with the extension (CALM_FILTER_KEY).

import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { scorePosts, type CalmPost } from '@/lib/calm/score'

export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_POSTS = 25
const MAX_FIELD = 6000

function keyOk(given: string | null): boolean {
  const want = process.env.CALM_FILTER_KEY
  if (!want) throw new Error('CALM_FILTER_KEY is not set')
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(want)
  return a.length === b.length && timingSafeEqual(a, b)
}

function field(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, MAX_FIELD) : undefined
}

export async function POST(req: Request) {
  try {
    if (!keyOk(req.headers.get('x-calm-key'))) {
      return NextResponse.json({ error: 'wrong key' }, { status: 401 })
    }
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }

  const body = (await req.json().catch(() => null)) as { posts?: unknown; topics?: unknown } | null
  if (!body || !Array.isArray(body.posts) || body.posts.length > MAX_POSTS) {
    return NextResponse.json({ error: `send { posts: [...] }, at most ${MAX_POSTS}` }, { status: 400 })
  }

  const posts: CalmPost[] = []
  for (const raw of body.posts as Array<Record<string, unknown>>) {
    const id = raw && typeof raw.id === 'string' ? raw.id.slice(0, 400) : ''
    const post: CalmPost = {
      id,
      author: field(raw?.author),
      text: field(raw?.text),
      quoted: field(raw?.quoted),
      images: field(raw?.images),
      link: field(raw?.link),
    }
    if (id && (post.text || post.quoted || post.images || post.link)) posts.push(post)
  }

  const topics = Array.isArray(body.topics)
    ? [...new Set((body.topics as unknown[]).map(field).filter((t): t is string => !!t).map((t) => t.slice(0, 60)))].slice(0, 20)
    : []

  try {
    return NextResponse.json({ verdicts: await scorePosts(posts, topics) })
  } catch (err) {
    console.error('[calm] scoring failed:', err)
    return NextResponse.json({ error: 'scoring failed' }, { status: 502 })
  }
}
