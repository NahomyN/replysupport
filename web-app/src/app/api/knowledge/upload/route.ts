import { NextRequest, NextResponse } from 'next/server'
import { getOpenAIClient } from '@/lib/openai'
import { toFile } from 'openai'
import { logger } from '@/lib/logger'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData()
    const vectorStoreId = String(form.get('vector_store_id') || '')
    const file = form.get('file') as File | null

    if (!vectorStoreId) {
      return NextResponse.json({ error: 'vector_store_id is required' }, { status: 400 })
    }
    if (!file) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 })
    }

    const client = getOpenAIClient()

    // Convert form file to an Uploadable for the OpenAI SDK
    const arrayBuffer = await file.arrayBuffer()
    const uploadable = await toFile(Buffer.from(arrayBuffer), file.name || 'upload.dat', {
      type: file.type || 'application/octet-stream',
    })

    const uploaded = await client.vectorStores.files.upload(vectorStoreId, uploadable)

    return NextResponse.json({ vector_store_id: vectorStoreId, file: uploaded })
  } catch (error: unknown) {
    logger.error('Knowledge upload error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'upload failed' }, { status: 500 })
  }
}
