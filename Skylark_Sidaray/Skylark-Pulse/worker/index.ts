import type { LiveConnection, QueryRequest } from '../shared/types';
import { analyzeBoards } from './engine';
import { explainWithGroq, groqModel, interpretWithGroq } from './groq';
import { fetchMondayBoards } from './monday';

type Env = {
  ASSETS: Fetcher;
  MONDAY_API_TOKEN?: string;
  MONDAY_DEALS_BOARD_ID?: string;
  MONDAY_WORK_ORDERS_BOARD_ID?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Unexpected analysis error.';
  return message.replace(/Bearer\s+\S+/gi, 'credential').replace(/[A-Za-z0-9_-]{32,}/g, '[redacted]');
}

function contextualQuery(request: QueryRequest): string {
  const query = request.query.trim();
  if (query.length > 500) throw new Error('Keep questions under 500 characters.');
  if (!query) throw new Error('Ask a business question to continue.');
  const shortFollowUp = query.split(/\s+/).length <= 6 && /what about|and |instead|compare|how about|fintech|energy|logistics|manufacturing/i.test(query);
  if (!shortFollowUp) return query;
  const prior = [...(request.history ?? [])].reverse().find((message) => message.role === 'user')?.content;
  return prior ? `${prior}. Follow-up: ${query}` : query;
}

async function handleQuery(request: Request, env: Env) {
  const input = await request.json() as QueryRequest;
  const query = contextualQuery(input);
  const { token, dealsBoardId, workOrdersBoardId } = resolveConnection(input.connection, env);
  if (!token || !dealsBoardId || !workOrdersBoardId) return json({ error: 'Connect monday.com with a token plus Deals and Work Orders board IDs.' }, 400);
  const boards = await fetchMondayBoards(token, dealsBoardId, workOrdersBoardId);
  let interpretedQuery = query;
  let interpretationSummary = 'The deterministic query parser was used.';
  let aiStatus: 'grounded' | 'fallback' = 'fallback';
  if (env.GROQ_API_KEY) {
    try {
      const interpretation = await interpretWithGroq(input.query, input.history, env);
      interpretedQuery = interpretation.query;
      interpretationSummary = interpretation.summary;
    } catch {
      interpretedQuery = query;
    }
  }
  const analysis = analyzeBoards(interpretedQuery, boards, 'live');
  if (env.GROQ_API_KEY) {
    try {
      analysis.explanation = await explainWithGroq(input.query, interpretedQuery, analysis, interpretationSummary, env);
      aiStatus = 'grounded';
    } catch {
      aiStatus = 'fallback';
    }
  }
  analysis.ai = { provider: 'Groq', model: groqModel(env), status: aiStatus, interpretedQuery };
  return json(analysis);
}

function resolveConnection(connection: LiveConnection | undefined, env: Env) {
  return {
    token: connection?.token || env.MONDAY_API_TOKEN,
    dealsBoardId: connection?.dealsBoardId || env.MONDAY_DEALS_BOARD_ID,
    workOrdersBoardId: connection?.workOrdersBoardId || env.MONDAY_WORK_ORDERS_BOARD_ID,
  };
}

async function handleConnect(request: Request, env: Env) {
  const input = await request.json() as { connection?: LiveConnection };
  const { token, dealsBoardId, workOrdersBoardId } = resolveConnection(input.connection, env);
  if (!token || !dealsBoardId || !workOrdersBoardId) return json({ error: 'Enter a monday.com token plus both numeric board IDs.' }, 400);
  const boards = await fetchMondayBoards(token, dealsBoardId, workOrdersBoardId);
  return json({
    connected: true,
    readOnly: true,
    mondayApiVersion: '2026-07',
    boards: boards.map((board) => ({ id: board.id, name: board.name, kind: board.kind, rows: board.rows.length })),
    connectedAt: new Date().toISOString(),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return json({ ok: true, service: 'Skylark Pulse', dataSource: 'monday.com only', readOnly: true, mondayApiVersion: '2026-07', explanationProvider: env.GROQ_API_KEY ? 'Groq' : 'deterministic fallback' });
    if (url.pathname === '/api/connect' && request.method === 'POST') {
      try { return await handleConnect(request, env); }
      catch (error) { return json({ error: safeError(error), retryable: true }, 502); }
    }
    if (url.pathname === '/api/query' && request.method === 'POST') {
      try { return await handleQuery(request, env); }
      catch (error) { return json({ error: safeError(error), retryable: true }, 502); }
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'API route not found.' }, 404);
    const asset = await env.ASSETS.fetch(request);
    const contentType = asset.headers.get('Content-Type') ?? '';
    if (!contentType.includes('text/html')) return asset;
    const origin = new URL(request.url).origin;
    const html = (await asset.text()).replaceAll('__OG_IMAGE_URL__', `${origin}/og.png`);
    return new Response(html, { status: asset.status, headers: asset.headers });
  },
} satisfies ExportedHandler<Env>;
