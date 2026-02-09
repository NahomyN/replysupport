import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { logger } from "./logger"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Centralized CORS headers builder: allow explicit origins only
export function buildCorsHeaders(request: Request, methods = 'POST, OPTIONS') {
  try {
    const origin = (request.headers.get('origin') || '').trim()
    const allowed = (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean)
    const allowOrigin = allowed.includes(origin) ? origin : ''
    const headers: Record<string, string> = {
      'Vary': 'Origin',
      'Access-Control-Allow-Headers': 'content-type, x-extension-id',
      'Access-Control-Allow-Methods': methods,
    }
    if (allowOrigin) headers['Access-Control-Allow-Origin'] = allowOrigin
    return new Headers(headers)
  } catch (error) {
    logger.error('Failed to build CORS headers', { error: error instanceof Error ? error.message : String(error) })
    return new Headers({ 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': methods })
  }
}
