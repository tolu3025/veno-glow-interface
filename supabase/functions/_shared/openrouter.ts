export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const DEFAULT_KIMI_MODELS = [
  'moonshotai/kimi-k3.2-flash',
  'moonshotai/kimi-k2.5',
  'moonshotai/kimi-k2.6',
];

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant' | string;
  content: string;
}

export interface OpenRouterCallOptions {
  messages: OpenRouterMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  stream?: boolean;
  models?: string[];
}

export function getOpenRouterApiKey(): string {
  const key = Deno.env.get('OPENROUTER_API_KEY')?.trim();
  if (!key) {
    throw new Error(
      'OPENROUTER_API_KEY is not configured in Supabase Edge Function secrets.'
    );
  }
  return key;
}

export function getKimiModelCandidates(customModels?: string[]): string[] {
  const envModel = Deno.env.get('OPENROUTER_MODEL')?.trim();
  const base = customModels && customModels.length > 0 ? customModels : DEFAULT_KIMI_MODELS;
  if (!envModel) return base;
  return [envModel, ...base.filter((m) => m !== envModel)];
}

export function extractJsonString(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

/**
 * Calls OpenRouter's OpenAI-compatible chat completions endpoint using Kimi models
 * with automatic model fallback and graceful fallback when a provider rejects json_object mode.
 */
export async function callOpenRouterKimi(
  options: OpenRouterCallOptions
): Promise<{ response: Response; modelUsed: string }> {
  const apiKey = getOpenRouterApiKey();
  const candidates = getKimiModelCandidates(options.models);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://www.venobot.com.ng',
    'X-Title': 'Veno Education',
  };

  let lastError = 'Unknown OpenRouter API error';

  for (const model of candidates) {
    const attemptPayloads: Array<Record<string, unknown>> = [];

    const basePayload: Record<string, unknown> = {
      model,
      messages: options.messages,
    };
    if (typeof options.temperature === 'number') {
      basePayload.temperature = options.temperature;
    }
    if (typeof options.maxTokens === 'number') {
      basePayload.max_tokens = options.maxTokens;
    }
    if (options.stream) {
      basePayload.stream = true;
    }

    if (options.jsonMode && !options.stream) {
      attemptPayloads.push({ ...basePayload, response_format: { type: 'json_object' } });
      attemptPayloads.push(basePayload);
    } else {
      attemptPayloads.push(basePayload);
    }

    for (let idx = 0; idx < attemptPayloads.length; idx++) {
      const response = await fetch(OPENROUTER_API_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(attemptPayloads[idx]),
      });

      if (response.ok) {
        return { response, modelUsed: model };
      }

      const errorText = await response.text();
      lastError = `${model} (${response.status}): ${errorText}`;
      console.warn(`OpenRouter call failed for ${model}:`, response.status, errorText);

      // Auth / credit / rate-limit errors should surface immediately
      if (response.status === 401 || response.status === 402 || response.status === 429) {
        const err = new Error(
          response.status === 402
            ? 'OpenRouter credits exhausted. Please top up your OpenRouter balance.'
            : response.status === 401
              ? 'Invalid OPENROUTER_API_KEY. Please check your OpenRouter API key.'
              : 'OpenRouter rate limit exceeded. Please try again shortly.'
        );
        (err as any).status = response.status;
        throw err;
      }

      // If json_object mode caused a 400, try the second payload (without response_format)
      if (response.status === 400 && idx < attemptPayloads.length - 1) {
        continue;
      }

      // Otherwise break inner loop and try next Kimi model candidate
      break;
    }
  }

  throw new Error(`OpenRouter API error: ${lastError}`);
}
