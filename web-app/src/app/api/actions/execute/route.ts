import { NextRequest, NextResponse } from 'next/server'
import { buildCorsHeaders } from '@/lib/utils'

type ExecuteActionBody = {
  action: string
  emailContent?: Record<string, unknown>
  parameters?: Record<string, unknown>
}

export async function POST(req: NextRequest) {
  const cors = buildCorsHeaders(req, 'POST, OPTIONS')
  try {
    const body = (await req.json()) as ExecuteActionBody
    const actionId = `act_${Math.random().toString(36).slice(2, 10)}`

    // For MVP, just echo back the action request
    return NextResponse.json({
      actionId,
      status: 'pending',
      message: `Received action: ${body.action}`,
      requiresApproval: body.action !== 'support',
    }, { headers: cors })
  } catch {
    return NextResponse.json(
      { error: { message: 'Invalid request payload' } },
      { status: 400, headers: cors },
    )
  }
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}
