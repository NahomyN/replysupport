import { NextResponse } from 'next/server'
import { getOpenAIClient } from '@/lib/openai'
import { logger } from '@/lib/logger'

export async function POST() {
  try {
    const client = getOpenAIClient()
    const store = await client.vectorStores.create({ name: 'replysupport-knowledge' })
    return NextResponse.json({ id: store.id, name: store.name })
  } catch (error: unknown) {
    logger.error('Vector store init error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'vector store init failed' }, { status: 500 })
  }
}
