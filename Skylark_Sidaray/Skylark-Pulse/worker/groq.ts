import type { QueryResponse } from '../shared/types';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-oss-20b';

type GroqEnv = {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
};

type Interpretation = {
  normalized_query: string;
  interpretation_summary: string;
};

type Explanation = {
  title: string;
  body: string;
  implications: string[];
  follow_ups: string[];
};

const interpretationSchema = {
  type: 'object',
  properties: {
    normalized_query: { type: 'string' },
    interpretation_summary: { type: 'string' },
  },
  required: ['normalized_query', 'interpretation_summary'],
  additionalProperties: false,
};

const explanationSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    body: { type: 'string' },
    implications: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3 },
    follow_ups: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 3 },
  },
  required: ['title', 'body', 'implications', 'follow_ups'],
  additionalProperties: false,
};

async function groqJson<T>(env: GroqEnv, schemaName: string, schema: object, messages: Array<{ role: 'system' | 'user'; content: string }>): Promise<T> {
  if (!env.GROQ_API_KEY) throw new Error('Groq is not configured.');
  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GROQ_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: env.GROQ_MODEL || DEFAULT_MODEL,
      messages,
      temperature: 0.15,
      max_completion_tokens: 1200,
      response_format: {
        type: 'json_schema',
        json_schema: { name: schemaName, strict: true, schema },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Groq returned ${response.status}.`);
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error('Groq returned an empty response.');
  return JSON.parse(content) as T;
}

export async function interpretWithGroq(query: string, history: Array<{ role: 'user' | 'assistant'; content: string }> | undefined, env: GroqEnv): Promise<{ query: string; summary: string }> {
  const prior = (history ?? []).slice(-6).map((message) => `${message.role}: ${message.content.slice(0, 500)}`).join('\n');
  const result = await groqJson<Interpretation>(env, 'founder_query', interpretationSchema, [
    {
      role: 'system',
      content: [
        'You interpret founder-level business intelligence questions for a read-only monday.com analytics product.',
        'Rewrite the question as one concise canonical analytics request while preserving explicit dates, periods, sectors, clients, owners, stages, and statuses.',
        'Supported concepts include pipeline, weighted pipeline, booked revenue, sector comparison, delivery risk, receivables, workforce assignments, clients, owners, board freshness, data health, and leadership briefs.',
        'Words such as each, every, all, both, any, and another are quantifiers or comparison instructions, never entity names or sector filters.',
        'If the user asks for a comparison across sectors, use the phrase "Compare sector performance" and do not invent a single-sector filter.',
        'Do not answer the question and do not calculate anything.',
      ].join(' '),
    },
    { role: 'user', content: `Conversation context:\n${prior || '(none)'}\n\nCurrent question:\n${query}` },
  ]);
  const normalized = result.normalized_query.trim();
  return { query: normalized && normalized.length <= 500 ? normalized : query, summary: result.interpretation_summary.trim() };
}

function narrativeSource(response: QueryResponse) {
  return {
    periodLabel: response.periodLabel,
    filters: response.filters,
    answer: response.answer,
    metrics: response.metrics,
    insights: response.insights,
    actions: response.actions,
    breakdown: response.breakdown,
    quality: response.quality,
    leadershipBrief: response.leadershipBrief,
    boardMeta: response.boardMeta.map(({ name, rows }) => ({ name, rows })),
  };
}

function numericTokens(value: unknown): Set<string> {
  const matches = JSON.stringify(value).match(/\d+(?:[.,]\d+)*/g) ?? [];
  return new Set(matches.map((token) => token.replace(/,/g, '')));
}

function isNumericallyGrounded(explanation: Explanation, source: unknown): boolean {
  const allowed = numericTokens(source);
  return [...numericTokens(explanation)].every((token) => allowed.has(token));
}

export async function explainWithGroq(originalQuery: string, interpretedQuery: string, response: QueryResponse, interpretationSummary: string, env: GroqEnv): Promise<QueryResponse['explanation']> {
  const source = narrativeSource(response);
  const result = await groqJson<Explanation>(env, 'grounded_explanation', explanationSchema, [
    {
      role: 'system',
      content: [
        'You are the executive explanation layer for Skylark Pulse.',
        'The supplied analytics JSON is the complete source of truth. Every number was computed deterministically from live monday.com boards.',
        'Explain what the evidence means for a founder in crisp, decision-oriented language.',
        'Never calculate new values, change a number, infer a missing fact, claim causation, or hide a data caveat.',
        'Use only numbers that appear verbatim in the analytics JSON. Clearly distinguish in-period performance from outside-period or undated pipeline.',
        'Do not mention implementation details. Keep the body to at most 70 words and each implication to one sentence.',
        'Follow-up questions must be answerable from Deals or Work Orders data.',
      ].join(' '),
    },
    {
      role: 'user',
      content: `Original question: ${originalQuery}\nInterpreted request: ${interpretedQuery}\nInterpretation: ${interpretationSummary}\n\nVerified analytics JSON:\n${JSON.stringify(source)}`,
    },
  ]);
  if (!isNumericallyGrounded(result, source)) throw new Error('Groq explanation introduced an unsupported number.');
  return {
    title: result.title.trim(),
    body: result.body.trim(),
    implications: result.implications.map((item) => item.trim()).filter(Boolean).slice(0, 3),
    followUps: result.follow_ups.map((item) => item.trim()).filter(Boolean).slice(0, 3),
  };
}

export function groqModel(env: GroqEnv) {
  return env.GROQ_MODEL || DEFAULT_MODEL;
}
