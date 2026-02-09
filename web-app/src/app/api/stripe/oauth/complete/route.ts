import { NextRequest, NextResponse } from 'next/server'
import { buildCorsHeaders } from '@/lib/utils'
import { takeHandle } from '@/lib/handle-store'
import { logger } from '@/lib/logger'

// Opaque handle exchange via Redis: callback stores tokens with TTL, we fetch and delete here

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req, 'POST, OPTIONS')
  try {
    const { handle } = await req.json().catch(() => ({}))
    if (!handle) {
      return NextResponse.json({ error: { message: 'Missing handle' } }, { status: 400, headers: cors })
    }
    const data = await takeHandle(handle)
    if (!data) {
      return NextResponse.json({ error: { message: 'Handle expired or not found' } }, { status: 410, headers: cors })
    }
    return NextResponse.json(data, { headers: cors })
  } catch (error: unknown) {
    logger.error('OAuth complete error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json({ error: { message: 'OAuth completion failed' } }, { status: 500, headers: cors })
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}
