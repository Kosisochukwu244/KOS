import { getEnvConfig } from '../config';

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiConfigError';
  }
}

export function isAiConfigured(): { configured: boolean; provider: string; reason?: string } {
  const cfg = getEnvConfig();
  if (cfg.aiProvider === 'cyberwave') {
    return {
      configured: false,
      provider: 'cyberwave',
      reason:
        'Cyberwave text-prompt auth header and text-only support must be confirmed before enabling Adapter B.',
    };
  }
  if (!cfg.llmBaseUrl || !cfg.llmApiKey || !cfg.llmModel) {
    return {
      configured: false,
      provider: 'openai-compatible',
      reason: 'Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL to enable live AI text generation.',
    };
  }
  return { configured: true, provider: 'openai-compatible' };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = 25_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runOpenAiCompatible(prompt: string): Promise<string> {
  const cfg = getEnvConfig();
  if (!cfg.llmBaseUrl || !cfg.llmApiKey || !cfg.llmModel) {
    throw new AiConfigError(
      'AI text generation is not configured (missing LLM_BASE_URL, LLM_API_KEY, or LLM_MODEL).',
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(cfg.llmBaseUrl);
  } catch {
    throw new AiConfigError('Invalid LLM_BASE_URL configuration.');
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== 'localhost' && parsedUrl.hostname !== '127.0.0.1') {
    throw new AiConfigError('LLM_BASE_URL must use HTTPS.');
  }

  const endpoint = `${cfg.llmBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const payload = JSON.stringify({
    model: cfg.llmModel,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content:
          'You are an agricultural extension assistant helping smallholder tomato farmers. Always return valid JSON matching the requested schema and never include pesticide brand names or dosages.',
      },
      { role: 'user', content: prompt },
    ],
  });

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.llmApiKey}`,
      },
      body: payload,
    },
    25_000,
  );

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`LLM endpoint returned ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new Error('LLM endpoint returned an empty response.');
  }
  return content;
}

export async function generateText(prompt: string): Promise<string> {
  const cfg = getEnvConfig();

  if (cfg.aiProvider === 'cyberwave') {
    throw new AiConfigError(
      `Cyberwave Adapter B (model ${cfg.cyberwaveModelUuid}) is intentionally disabled until its auth header format and text-only prompt support are verified.`,
    );
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await runOpenAiCompatible(prompt);
    } catch (err) {
      lastError = err;
      if (err instanceof AiConfigError) throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('AI text generation failed.');
}
