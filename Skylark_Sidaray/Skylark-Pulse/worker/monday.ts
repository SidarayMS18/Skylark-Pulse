import type { BoardData, BoardRow } from './model';

type MondayColumn = { id: string; title: string; type: string };
type MondayItem = { id: string; name: string; created_at?: string; updated_at?: string; column_values: Array<{ id: string; text?: string | null; value?: string | null }> };
type Page = { cursor?: string | null; items: MondayItem[] };

const ENDPOINT = 'https://api.monday.com/v2';
const API_VERSION = '2026-07';

function valueText(value: MondayItem['column_values'][number]): string {
  if (value.text?.trim()) return value.text.trim();
  if (!value.value) return '';
  try {
    const parsed = JSON.parse(value.value) as unknown;
    if (typeof parsed === 'string' || typeof parsed === 'number' || typeof parsed === 'boolean') return String(parsed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
    const record = parsed as Record<string, unknown>;
    for (const candidate of ['text', 'label', 'name', 'date', 'value', 'number']) {
      const entry = record[candidate];
      if (typeof entry === 'string' || typeof entry === 'number') return String(entry);
    }
  } catch {
    return value.value.trim();
  }
  return '';
}

async function gql<T>(token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: token, 'Content-Type': 'application/json', 'API-Version': API_VERSION },
    body: JSON.stringify({ query, variables }),
  });
  const payload = await response.json() as { data?: T; errors?: Array<{ message: string }> };
  if (!response.ok) throw new Error(`monday.com returned HTTP ${response.status}.`);
  if (payload.errors?.length) throw new Error(payload.errors.map((error) => error.message).join(' '));
  if (!payload.data) throw new Error('monday.com returned no board data.');
  return payload.data;
}

function validateBoardId(id: string): string {
  if (!/^\d{4,20}$/.test(id)) throw new Error('Board IDs must be numeric monday.com board IDs.');
  return id;
}

async function fetchBoard(token: string, boardId: string, kind: BoardData['kind']): Promise<BoardData> {
  const safeId = validateBoardId(boardId);
  const first = await gql<{ boards: Array<{ id: string; name: string; columns: MondayColumn[]; items_page: Page }> }>(token, `
    query { boards(ids: [${safeId}]) { id name columns { id title type } items_page(limit: 500) {
      cursor items { id name created_at updated_at column_values { id text value } }
    } } }
  `);
  const board = first.boards[0];
  if (!board) throw new Error(`Board ${safeId} was not found or is not accessible to this token.`);
  const items = [...board.items_page.items];
  let cursor = board.items_page.cursor;
  let pageCount = 1;
  while (cursor && pageCount < 20) {
    const next = await gql<{ next_items_page: Page }>(token, `
      query Next($cursor: String!) { next_items_page(limit: 500, cursor: $cursor) {
        cursor items { id name created_at updated_at column_values { id text value } }
      } }
    `, { cursor });
    items.push(...next.next_items_page.items);
    cursor = next.next_items_page.cursor;
    pageCount += 1;
  }
  const columns = new Map(board.columns.map((column) => [column.id, column.title]));
  const rows: BoardRow[] = items.map((item) => ({
    id: item.id,
    name: item.name,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    values: Object.fromEntries(item.column_values.map((value) => [columns.get(value.id) ?? value.id, valueText(value)])),
  }));
  return { id: board.id, name: board.name, kind, rows };
}

export async function fetchMondayBoards(token: string, dealsBoardId: string, workOrdersBoardId: string): Promise<BoardData[]> {
  if (!token || token.length < 20) throw new Error('A valid monday.com API token is required to connect.');
  return Promise.all([
    fetchBoard(token, dealsBoardId, 'deals'),
    fetchBoard(token, workOrdersBoardId, 'work_orders'),
  ]);
}
