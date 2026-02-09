import { NextRequest, NextResponse } from 'next/server'
import { getOpenAIClient, OPENAI_DEFAULT_MODEL } from '@/lib/openai'
import { buildCorsHeaders } from '@/lib/utils'
import { logger } from '@/lib/logger'

type GenerateDraftInput = {
  email_text: string
  context?: { subject?: string; from?: string; customerId?: string } | null
  // preferred path: Responses API with file_search
  vector_store_id?: string
  // fallback path: Assistants v2
  assistant_id?: string
}

export async function POST(request: NextRequest) {
  try {
    const { assistant_id, vector_store_id, email_text, context }: GenerateDraftInput = await request.json()

    // CORS headers
    const cors = buildCorsHeaders(request, 'POST, OPTIONS')

    // Input validation (simple & strict length caps)
    const trimmedEmail = (email_text || '').trim()
    if (!trimmedEmail) return NextResponse.json({ error: 'email_text is required' }, { status: 400, headers: cors })
    if (trimmedEmail.length > 10000) return NextResponse.json({ error: 'email_text too long' }, { status: 400, headers: cors })

    const safeContext = {
      subject: (context?.subject || '').toString().slice(0, 512),
      from: (context?.from || '').toString().slice(0, 512),
      customerId: context?.customerId ? String(context.customerId).slice(0, 128) : undefined,
    }

    const client = getOpenAIClient()

    const resolvedVectorStore = vector_store_id || process.env.OPENAI_VECTOR_STORE_ID
    if (resolvedVectorStore) {
      // Simple Responses API call without tool_resources (some accounts don't accept it)
      const response = await withTimeout(30000, client.responses.create({
        model: OPENAI_DEFAULT_MODEL,
        input: buildUserMessage(trimmedEmail, safeContext),
        metadata: { source: 'replysupport' },
      } as Record<string, unknown>))

      const draft = extractResponseText(response)
      const citations = extractResponseCitations(response)
      return NextResponse.json({ draft, citations, via: 'responses' }, { headers: cors })
    }

    // Fallback: Assistants path (requires assistant id)
    const resolvedAssistantId = assistant_id || process.env.OPENAI_ASSISTANT_ID
    if (!resolvedAssistantId) {
      // No vector store and no assistant provided: fall back to simple Responses API without tools
      const response = await withTimeout(30000, client.responses.create({
        model: OPENAI_DEFAULT_MODEL,
        input: buildUserMessage(trimmedEmail, safeContext),
        metadata: { source: 'replysupport' },
      } as Record<string, unknown>))
      const draft = extractResponseText(response)
      const citations = extractResponseCitations(response)
      return NextResponse.json({ draft, citations, via: 'responses-basic' }, { headers: cors })
    }

    // Assistants fallback (with soft timeout)
    const thread = await withTimeout(30000, client.beta.threads.create({}))
    await withTimeout(30000, client.beta.threads.messages.create(thread.id, { role: 'user', content: buildUserMessage(trimmedEmail, safeContext) }))
    const run = await withTimeout(30000, client.beta.threads.runs.create(thread.id, { assistant_id: resolvedAssistantId as string, model: OPENAI_DEFAULT_MODEL }))
    let status = run.status, attempts = 0
    while (status !== 'completed' && status !== 'failed' && attempts < 30) {
      await sleep(300)
      const updated = await withTimeout(30000, client.beta.threads.runs.retrieve(run.id, { thread_id: thread.id }))
      status = updated.status
      attempts += 1
    }
    if (status !== 'completed') return NextResponse.json({ error: 'generation timeout' }, { status: 504, headers: cors })
    const messages = await withTimeout(30000, client.beta.threads.messages.list(thread.id))
    const latest = messages.data.find(m => m.role === 'assistant')
    const content = latest?.content?.[0]
    const textValue = (content as unknown as Record<string, unknown> & { text?: { value?: string } })?.text?.value ?? ''
    const citations = extractCitations(content)
    return NextResponse.json({ draft: textValue, citations, via: 'assistants' }, { headers: cors })
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    // Sanitize error message
    const message = errorMessage.includes('timeout') ? 'generation timeout' : 'generate failed'
    const cors = buildCorsHeaders(request, 'POST, OPTIONS')
    logger.error('generate-draft error', { message: errorMessage })
    const debug = process.env.DEBUG_MODE === 'true' ? errorMessage : undefined
    return NextResponse.json({ error: message, ...(debug ? { debug } : {}) }, { status: message === 'generation timeout' ? 504 : 500, headers: cors })
  }
}

function buildUserMessage(emailText: string, ctx?: GenerateDraftInput['context']) {
  const header = [
    ctx?.subject ? `Subject: ${ctx.subject}` : null,
    ctx?.from ? `From: ${ctx.from}` : null,
    ctx?.customerId ? `CustomerId: ${ctx.customerId}` : null,
  ]
    .filter(Boolean)
    .join('\n')

  const instructions = `Please draft a support reply using the knowledge base via file_search. Include concise citations [#] at end. Do not invent policy or PII. Ask for clarification if unsure.`
  return `${instructions}\n\n${header ? header + '\n\n' : ''}${emailText}`
}

function extractCitations(content: unknown) {
  // Assistants API annotates text segments; surface filenames/ids if available
  try {
    const textContent = content as Record<string, unknown> & { text?: { annotations?: Array<Record<string, unknown>> } }
    const annotations = textContent?.text?.annotations || []
    return annotations
      .map((a: Record<string, unknown>) => ({
        type: a?.type,
        file_id: (a?.file_citation as Record<string, unknown>)?.file_id,
        quote: a?.text,
      }))
      .filter((c: Record<string, unknown>) => c.file_id)
  } catch {
    return []
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function withTimeout<T>(ms: number, promise: Promise<T>): Promise<T> {
  return Promise.race<T>([
    promise,
    new Promise<T>((_resolve, reject) => setTimeout(() => reject(new Error('timeout')), ms)) as Promise<T>,
  ])
}

export async function OPTIONS(request: Request) {
  const headers = buildCorsHeaders(request, 'POST, OPTIONS')
  return new NextResponse(null, { status: 204, headers })
}

function extractResponseText(response: unknown) {
  try {
    const r = response as Record<string, unknown>
    const text = r?.output_text
    if (text) return text
    const output = r?.output as Array<Record<string, unknown>> | undefined
    const content = output?.[0]?.content as Array<Record<string, unknown>> | undefined
    const textObj = content?.[0] as Record<string, unknown> & { text?: { value?: string } } | undefined
    return textObj?.text?.value || ''
  } catch {
    return ''
  }
}

function extractResponseCitations(response: unknown) {
  try {
    const r = response as Record<string, unknown>
    const output = r?.output as Array<Record<string, unknown>> | undefined
    const content = output?.[0]?.content as Array<Record<string, unknown>> | undefined
    const textObj = content?.[0] as Record<string, unknown> & { text?: { annotations?: Array<Record<string, unknown>> } } | undefined
    const annotations = textObj?.text?.annotations || []
    return annotations
      .map((a: Record<string, unknown>) => ({
        type: a?.type,
        file_id: (a?.file_citation as Record<string, unknown>)?.file_id,
        quote: a?.text,
      }))
      .filter((c: Record<string, unknown>) => c.file_id)
  } catch {
    return []
  }
}
