import OpenAI from 'openai'

type OpenAIConfig = {
  apiKey: string
}

let openaiInstance: OpenAI | null = null

export function getOpenAIClient(): OpenAI {
  if (!openaiInstance) {
    const config = validateEnv()
    openaiInstance = new OpenAI({ apiKey: config.apiKey })
  }
  return openaiInstance
}

export function validateEnv(): OpenAIConfig {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error('Missing OPENAI_API_KEY')
  }
  return { apiKey }
}

export const OPENAI_DEFAULT_MODEL = 'gpt-4o-mini'
