import { NextRequest, NextResponse } from 'next/server'
import { getOpenAIClient, OPENAI_DEFAULT_MODEL } from '@/lib/openai'
import { logger } from '@/lib/logger'

export async function POST(request: NextRequest) {
  try {
    const { vector_store_id } = await request.json()
    if (!vector_store_id) {
      return NextResponse.json({ error: 'vector_store_id is required' }, { status: 400 })
    }

    const client = getOpenAIClient()

    const assistant = await client.beta.assistants.create({
      name: 'ReplySupport Draft Agent',
      model: OPENAI_DEFAULT_MODEL,
      instructions:
        'You draft customer support replies using retrieved snippets. Include concise citations. Never invent policy or PII. Ask for clarification if unsure.',
      tools: [{ type: 'file_search' as const }],
      tool_resources: {
        file_search: {
          vector_store_ids: [vector_store_id],
        },
      },
    })

    return NextResponse.json({ assistant_id: assistant.id })
  } catch (error: unknown) {
    logger.error('Assistant init error', { message: error instanceof Error ? error.message : 'Unknown error' })
    return NextResponse.json({ error: error instanceof Error ? error.message : 'assistant init failed' }, { status: 500 })
  }
}
