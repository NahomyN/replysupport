import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { logger } from "./logger"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Chrome extensions make requests from chrome-extension://<id> origins.
// These IDs are unpredictable when loaded unpacked, so we allow any
// chrome-extension:// origin automatically rather than whitelisting specific IDs.
const isChromeExtensionOrigin = (origin: string) =>
  origin.startsWith('chrome-extension://')

// Centralized CORS headers builder: allow explicit origins + Chrome extensions
export function buildCorsHeaders(request: Request, methods = 'POST, OPTIONS') {
  try {
    const origin = (request.headers.get('origin') || '').trim()
    const allowed = (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean)
    const isAllowed = allowed.includes(origin) || isChromeExtensionOrigin(origin)
    const allowOrigin = isAllowed ? origin : ''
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
