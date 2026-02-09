import { NextRequest, NextResponse } from 'next/server'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

type ApprovalLogInput = {
  actor: string
  type: 'reply' | 'refund' | 'plan_change'
  payload: unknown
  citations?: Array<{ file_id?: string; quote?: string }>
}

export async function POST(request: NextRequest) {
  const cors = buildCorsHeaders(request, 'POST, OPTIONS')
  try {
    const { actor, type, payload, citations }: ApprovalLogInput = await request.json()
    if (!actor) return NextResponse.json({ error: 'actor is required' }, { status: 400, headers: cors })
    if (!type) return NextResponse.json({ error: 'type is required' }, { status: 400, headers: cors })

    // CQ-7: Recursive sanitization for nested objects
    const safePayload = sanitizePayload(payload)

    // MVP: echo back; in future, persist to DB
    return NextResponse.json({
      saved: true,
      at: new Date().toISOString(),
      actor,
      type,
      payload: safePayload,
      citations: citations || [],
    }, { headers: cors })
  } catch (error: unknown) {
    logger.error('Approval log error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json({ error: 'log failed' }, { status: 500, headers: cors })
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}

// CQ-7: Recursive sanitization that handles nested objects
function sanitizePayload(input: unknown, depth = 0): unknown {
  try {
    if (input == null) return {}
    // Prevent infinite recursion
    if (depth > 5) return { note: 'max depth exceeded' }
    const json = JSON.stringify(input)
    if (json.length > 2048) return { note: 'truncated' }

    if (typeof input === 'string') {
      const s = input.replace(/\n/g, '\\n')
      return s.length > 512 ? s.slice(0, 512) + '...' : s
    }

    if (Array.isArray(input)) {
      return input.slice(0, 20).map(item => sanitizePayload(item, depth + 1))
    }

    if (typeof input === 'object') {
      const obj = input as Record<string, unknown>
      const safe: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(obj)) {
        safe[k] = sanitizePayload(v, depth + 1)
      }
      return safe
    }

    // Primitives (numbers, booleans) pass through
    return input
  } catch {
    return { note: 'invalid' }
  }
}
