import { NextResponse } from 'next/server'
import crypto from 'crypto'

interface ApiErrorOptions {
  code: string
  message: string
  status: number
  headers?: Headers
}

export function apiError({ code, message, status, headers }: ApiErrorOptions): NextResponse {
  const body = {
    error: {
      code,
      message,
      timestamp: new Date().toISOString(),
      requestId: crypto.randomUUID(),
    },
  }
  return NextResponse.json(body, { status, headers: headers || undefined })
}
