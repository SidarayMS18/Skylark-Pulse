import type { Breakdown, Insight, Metric, QualityIssue, QueryResponse } from '../shared/types';
import type { BoardData, BoardRow, Deal, Money, WorkOrder } from './model';

const DEAL_FIELDS = {
  client: ['client code', 'client', 'account', 'customer', 'company', 'organisation', 'organization'],
  sector: ['sector service', 'sector', 'industry', 'vertical', 'market segment', 'business sector'],
  status: ['deal status', 'status'],
  stage: ['deal stage', 'pipeline stage', 'sales stage', 'stage'],
  amount: ['masked deal value', 'deal value', 'amount', 'value', 'revenue', 'acv', 'contract value', 'opportunity value', 'deal size', 'opportunity size', 'estimated value', 'bid value'],
  probability: ['closure probability', 'win probability', 'close probability', 'probability', 'confidence', 'likelihood', 'probability %'],
  closeDate: ['tentative close date', 'expected close date', 'expected close', 'expected closure date', 'expected closing date', 'likely close date', 'target close date', 'probable close date'],
  actualCloseDate: ['close date a', 'actual close date', 'won date'],
  createdDate: ['created date'],
  owner: ['owner code', 'bd kam personnel code', 'owner', 'deal owner', 'sales owner', 'account executive', 'ae'],
};

const WORK_FIELDS = {
  client: ['customer name code', 'customer code', 'client code', 'client', 'account', 'customer', 'company', 'organisation', 'organization'],
  sector: ['sector', 'industry', 'vertical', 'market segment'],
  status: ['execution status', 'work order status', 'project status', 'delivery status', 'phase', 'status'],
  value: ['amount in rupees excl of gst masked', 'order value excl gst', 'order value', 'amount', 'value', 'revenue', 'budget', 'contract value'],
  receivable: ['amount receivable masked', 'accounts receivable', 'receivable', 'ar'],
  progress: ['progress', 'completion', 'completion %', 'percent complete', '% complete', 'percent completion', 'completed percentage'],
  dueDate: ['probable end date', 'expected end date', 'work order due date', 'project due date', 'project end date', 'due date', 'deadline', 'end date', 'target date', 'expected completion date', 'planned end date', 'target completion date'],
  startDate: ['probable start date', 'expected start date', 'start date', 'started', 'kickoff date', 'commencement date'],
  owner: ['bd kam personnel code', 'owner code', 'owner', 'project lead', 'delivery owner', 'manager', 'lead'],
  risk: ['risk', 'risk flag', 'health', 'rag', 'risk status'],
  workers: ['workers', 'worker count', 'number of workers', 'no of workers', 'total workers', 'assigned workers', 'workers deployed', 'manpower', 'manpower count', 'crew size', 'team size', 'headcount', 'resource count', 'employee count'],
};

const key = (value: string) => value.toLowerCase().replace(/[_-]+/g, ' ').replace(/[^a-z0-9% ]/g, '').replace(/\s+/g, ' ').trim();
const clean = (value?: string | null) => value?.replace(/\s+/g, ' ').trim() || null;

function field(row: BoardRow, aliases: string[]): string | null {
  const entries = Object.entries(row.values);
  const exact = aliases.map((alias) => entries.find(([title]) => key(title) === alias)).find(Boolean);
  if (exact) return clean(exact[1]);
  const fuzzy = aliases.map((alias) => entries.find(([title]) => key(title).includes(alias) || alias.includes(key(title)))).find(Boolean);
  return fuzzy ? clean(fuzzy[1]) : null;
}

function isImportArtifact(row: BoardRow): boolean {
  const entries = Object.entries(row.values);
  const headerMatches = entries.filter(([title, value]) => clean(value) && key(title) === key(value)).length;
  if (headerMatches >= 4) return true;
  const genericTitles = new Set(['name', 'person', 'status', 'date']);
  const semanticValues = entries.filter(([title, value]) => clean(value) && !genericTitles.has(key(title))).length;
  return semanticValues === 0 && (!clean(row.name) || /^item\s+\d+$/i.test(row.name));
}

function canonicalSector(value: string | null): string | null {
  if (!value) return null;
  const normalized = key(value);
  if (/energy|power|utility|renewable|solar|wind|grid/.test(normalized)) return 'Energy';
  if (/fintech|fin tech|bank|financial/.test(normalized)) return 'Fintech';
  if (/logistic|freight|supply chain/.test(normalized)) return 'Logistics';
  if (/manufactur|industrial|factory/.test(normalized)) return 'Manufacturing';
  if (/health|medical|pharma/.test(normalized)) return 'Healthcare';
  if (/retail|commerce|consumer/.test(normalized)) return 'Retail';
  return value.trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function parseMoney(value: string | null): Money {
  if (!value) return { value: null, currency: 'INR' };
  const lowered = value.toLowerCase().trim();
  const currency = /\$|usd/.test(lowered) ? 'USD' : /€|eur/.test(lowered) ? 'EUR' : /£|gbp/.test(lowered) ? 'GBP' : 'INR';
  const negative = /^\s*-|\(.*\)/.test(lowered);
  const numeric = Number(lowered.replace(/[^0-9.,-]/g, '').replace(/,/g, '').replace(/(?!^)-/g, ''));
  if (!Number.isFinite(numeric)) return { value: null, currency };
  let multiplier = 1;
  if (/crore|\bcr\b/.test(lowered)) multiplier = 10_000_000;
  else if (/lakh|\blac\b/.test(lowered)) multiplier = 100_000;
  else if (/billion|\bbn\b|\bb\b/.test(lowered)) multiplier = 1_000_000_000;
  else if (/million|\bmn\b|\bm\b/.test(lowered)) multiplier = 1_000_000;
  else if (/thousand|\bk\b/.test(lowered)) multiplier = 1_000;
  return { value: numeric * multiplier * (negative ? -1 : 1), currency };
}

function parseRatio(value: string | null): number | null {
  if (!value) return null;
  const normalized = key(value);
  if (/^high$|very likely|strong/.test(normalized)) return .75;
  if (/^medium$|moderate/.test(normalized)) return .5;
  if (/^low$|unlikely/.test(normalized)) return .25;
  const numeric = Number(value.replace(/[^0-9.-]/g, ''));
  if (!Number.isFinite(numeric)) return null;
  return Math.max(0, Math.min(1, numeric > 1 ? numeric / 100 : numeric));
}

function parseCount(value: string | null): number | null {
  if (!value) return null;
  const normalized = value.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!normalized) return null;
  const count = Number(normalized[0]);
  return Number.isFinite(count) && count >= 0 ? count : null;
}

function parseDate(value: string | null): { date: Date | null; ambiguous: boolean } {
  if (!value) return { date: null, ambiguous: false };
  const text = value.trim();
  const iso = text.match(/^(\d{4})[-/]([01]?\d)[-/]([0-3]?\d)/);
  if (iso) {
    const date = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
    return { date: Number.isNaN(date.getTime()) ? null : date, ambiguous: false };
  }
  const numeric = text.match(/^([0-3]?\d)[-/.]([0-3]?\d)[-/.](\d{2,4})$/);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    const year = Number(numeric[3]) < 100 ? 2000 + Number(numeric[3]) : Number(numeric[3]);
    const ambiguous = first <= 12 && second <= 12;
    const day = first > 12 ? first : second > 12 ? second : first;
    const month = first > 12 ? second : second > 12 ? first : second;
    const date = new Date(Date.UTC(year, month - 1, day));
    return { date: Number.isNaN(date.getTime()) ? null : date, ambiguous };
  }
  const parsed = new Date(text);
  return { date: Number.isNaN(parsed.getTime()) ? null : new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())), ambiguous: false };
}

function normalizeDeals(board: BoardData): Deal[] {
  return board.rows.filter((row) => !isImportArtifact(row)).map((row) => {
    const close = parseDate(field(row, DEAL_FIELDS.closeDate));
    const actualClose = parseDate(field(row, DEAL_FIELDS.actualCloseDate));
    return {
      id: row.id, name: row.name, client: field(row, DEAL_FIELDS.client), sector: canonicalSector(field(row, DEAL_FIELDS.sector)),
      status: field(row, DEAL_FIELDS.status), stage: field(row, DEAL_FIELDS.stage), owner: field(row, DEAL_FIELDS.owner), amount: parseMoney(field(row, DEAL_FIELDS.amount)),
      probability: parseRatio(field(row, DEAL_FIELDS.probability)), closeDate: close.date, actualCloseDate: actualClose.date, dateAmbiguous: close.ambiguous || actualClose.ambiguous,
      createdDate: parseDate(field(row, DEAL_FIELDS.createdDate) ?? row.createdAt ?? null).date, updatedDate: parseDate(row.updatedAt ?? null).date,
    };
  });
}

function normalizeWorkOrders(board: BoardData): WorkOrder[] {
  return board.rows.filter((row) => !isImportArtifact(row)).map((row) => {
    const due = parseDate(field(row, WORK_FIELDS.dueDate));
    return {
      id: row.id, name: row.name, client: field(row, WORK_FIELDS.client), sector: canonicalSector(field(row, WORK_FIELDS.sector)),
      status: field(row, WORK_FIELDS.status), owner: field(row, WORK_FIELDS.owner), value: parseMoney(field(row, WORK_FIELDS.value)), receivable: parseMoney(field(row, WORK_FIELDS.receivable)),
      progress: parseRatio(field(row, WORK_FIELDS.progress)), dueDate: due.date, startDate: parseDate(field(row, WORK_FIELDS.startDate)).date,
      updatedDate: parseDate(row.updatedAt ?? null).date, explicitRisk: field(row, WORK_FIELDS.risk), workerCount: parseCount(field(row, WORK_FIELDS.workers)), dateAmbiguous: due.ambiguous,
    };
  });
}

function isWon(stage: string | null) { return /won|closed won|contracted|signed/.test(key(stage ?? '')); }
function isLost(stage: string | null) { return /lost|closed lost|disqualified|cancel|dead/.test(key(stage ?? '')); }
function isWonDeal(deal: Deal) { return isWon(`${deal.status ?? ''} ${deal.stage ?? ''}`); }
function isLostDeal(deal: Deal) { return isLost(`${deal.status ?? ''} ${deal.stage ?? ''}`); }
function isActiveDeal(deal: Deal) { return !isWonDeal(deal) && !isLostDeal(deal); }
function isComplete(status: string | null) { return /^(complete|completed|done|closed|delivered|fully completed)$/.test(key(status ?? '')); }
function isAtRisk(order: WorkOrder) { return /risk|delay|blocked|red|critical|off track|pause|stuck|struck/.test(key(`${order.status ?? ''} ${order.explicitRisk ?? ''}`)); }

function stageProbability(deal: Deal): number {
  if (deal.probability !== null) return deal.probability;
  const stage = key(deal.stage ?? '');
  if (isWonDeal(deal)) return 1;
  if (isLostDeal(deal)) return 0;
  if (/negotiat|commercial|legal/.test(stage)) return .75;
  if (/proposal|solution/.test(stage)) return .55;
  if (/qualified|qualify/.test(stage)) return .3;
  if (/discover|lead|new/.test(stage)) return .15;
  return .25;
}

type Period = { start: Date; end: Date; label: string; explicit: boolean };
function quarter(date: Date, offset = 0): Period {
  const absolute = date.getUTCFullYear() * 4 + Math.floor(date.getUTCMonth() / 3) + offset;
  const year = Math.floor(absolute / 4);
  const q = absolute % 4;
  return { start: new Date(Date.UTC(year, q * 3, 1)), end: new Date(Date.UTC(year, q * 3 + 3, 1)), label: `Q${q + 1} ${year}`, explicit: true };
}
function queryPeriod(query: string, now: Date): Period {
  const q = key(query);
  if (/last quarter|previous quarter/.test(q)) return quarter(now, -1);
  if (/this year|current year|year to date|ytd/.test(q)) return { start: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), end: new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1)), label: `${now.getUTCFullYear()} YTD`, explicit: true };
  if (/this month|current month/.test(q)) return { start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)), label: now.toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }), explicit: true };
  const current = quarter(now);
  current.explicit = /this quarter|current quarter|\bq[1-4]\b/.test(q);
  return current;
}
function inPeriod(date: Date | null, period: Period) { return Boolean(date && date >= period.start && date < period.end); }

function detectSector(query: string, sectors: Array<string | null>): string | null {
  const lower = query.toLowerCase();
  const knownMention = canonicalSector(lower);
  if (knownMention && ['Energy', 'Fintech', 'Logistics', 'Manufacturing', 'Healthcare', 'Retail'].includes(knownMention)) return knownMention;
  const unique = [...new Set(sectors.filter(Boolean) as string[])].sort((a, b) => b.length - a.length);
  const direct = unique
    .map((sector) => ({ sector, position: lower.lastIndexOf(sector.toLowerCase()) }))
    .filter((candidate) => candidate.position >= 0)
    .sort((a, b) => b.position - a.position)[0]?.sector;
  if (direct) return direct;
  const raw = lower.match(/(?:for|in|within)\s+([a-z &-]{2,30}?)(?:\s+sector|\s+industry)(?:\b|$)/)?.[1];
  if (!raw || /^(?:each|every|all|any|both|another|the|each of the)$/.test(raw.trim())) return null;
  return canonicalSector(raw);
}

function dominantCurrency(money: Money[]): string {
  const counts = new Map<string, number>();
  money.filter((item) => item.value !== null).forEach((item) => counts.set(item.currency, (counts.get(item.currency) ?? 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'INR';
}
function sumMoney(money: Money[], currency: string): number { return money.reduce((sum, item) => sum + (item.currency === currency ? item.value ?? 0 : 0), 0); }
function formatMoney(value: number, currency = 'INR'): string {
  const sign = value < 0 ? '-' : '';
  const absolute = Math.abs(value);
  if (currency === 'INR') {
    if (absolute >= 10_000_000) return `${sign}₹${(absolute / 10_000_000).toFixed(absolute >= 1_000_000_000 ? 1 : 2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} Cr`;
    if (absolute >= 100_000) return `${sign}₹${(absolute / 100_000).toFixed(1).replace(/\.0$/, '')} L`;
    return `${sign}₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(absolute)}`;
  }
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : `${currency} `;
  if (absolute >= 1_000_000) return `${sign}${symbol}${(absolute / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (absolute >= 1_000) return `${sign}${symbol}${(absolute / 1_000).toFixed(0)}K`;
  return `${sign}${symbol}${absolute.toFixed(0)}`;
}
function percent(value: number) { return `${Math.round(value * 100)}%`; }

const QUERY_STOP_WORDS = new Set([
  'a', 'about', 'all', 'an', 'and', 'any', 'are', 'at', 'be', 'by', 'can', 'could', 'current', 'do', 'does', 'for', 'from',
  'count', 'give', 'how', 'i', 'in', 'is', 'it', 'list', 'many', 'me', 'number', 'of', 'on', 'our', 'please', 'quarter', 'show', 'tell', 'that', 'the',
  'their', 'there', 'this', 'to', 'us', 'what', 'when', 'where', 'which', 'who', 'with', 'would', 'you',
]);

function meaningfulTokens(query: string): string[] {
  return [...new Set(key(query).split(' ').filter((token) => token.length > 2 && !QUERY_STOP_WORDS.has(token)))];
}

function canonicalNames(values: Array<string | null>): string[] {
  const names = new Map<string, string>();
  values.filter(Boolean).forEach((value) => {
    const cleaned = clean(value);
    if (cleaned && !names.has(key(cleaned))) names.set(key(cleaned), cleaned);
  });
  return [...names.values()];
}

function qualityReport(deals: Deal[], orders: WorkOrder[], recordsRead: number): QueryResponse['quality'] {
  const issues: QualityIssue[] = [];
  const add = (code: string, label: string, detail: string, count: number, severity: QualityIssue['severity']) => { if (count) issues.push({ code, label, detail, count, severity }); };
  add('deal_amount_missing', 'Deal value missing', 'Excluded from pipeline value and weighted forecast.', deals.filter((deal) => deal.amount.value === null).length, 'warning');
  add('deal_close_missing', 'Expected close date missing', 'Excluded from period-based pipeline metrics.', deals.filter((deal) => !deal.closeDate).length, 'warning');
  add('deal_probability_missing', 'Probability missing', 'Stage-based probability was used for weighted forecast.', deals.filter((deal) => deal.probability === null && isActiveDeal(deal)).length, 'info');
  add('deal_sector_missing', 'Deal sector missing', 'Excluded from sector-specific comparisons.', deals.filter((deal) => !deal.sector).length, 'warning');
  add('order_due_missing', 'Probable end date missing', 'Delivery timing and overdue checks are incomplete.', orders.filter((order) => !order.dueDate).length, 'warning');
  add('order_status_missing', 'Execution status missing', 'Excluded from execution-status counts.', orders.filter((order) => !order.status).length, 'info');
  const workerRows = orders.filter((order) => order.workerCount !== null).length;
  if (workerRows) add('order_workers_missing', 'Worker count missing', 'Excluded from workforce totals.', orders.filter((order) => order.workerCount === null && !isComplete(order.status)).length, 'info');
  add('client_missing', 'Client name missing', 'Cross-board client matching is incomplete.', [...deals, ...orders].filter((record) => !record.client).length, 'info');
  add('ambiguous_dates', 'Ambiguous numeric dates', 'Interpreted as day-first (DD/MM/YYYY).', [...deals, ...orders].filter((record) => record.dateAmbiguous).length, 'warning');
  const currencies = new Set([...deals.map((deal) => deal.amount), ...orders.map((order) => order.value)].filter((money) => money.value !== null).map((money) => money.currency));
  add('mixed_currencies', 'Multiple currencies detected', 'Totals show the dominant currency only; no FX conversion was assumed.', Math.max(0, currencies.size - 1), 'warning');
  add('import_artifacts', 'Import artifacts skipped', 'Placeholder or repeated-header rows were retrieved but excluded from analytics.', recordsRead - deals.length - orders.length, 'info');
  const usableRecords = deals.filter((deal) => deal.stage || deal.amount.value !== null || deal.closeDate).length + orders.filter((order) => order.status || order.value.value !== null || order.dueDate).length;
  const weighted = issues.reduce((sum, issue) => sum + issue.count * (issue.severity === 'critical' ? 4 : issue.severity === 'warning' ? 2 : 1), 0);
  return { score: Math.max(38, Math.round(100 - (weighted / Math.max(1, recordsRead * 4)) * 100)), recordsRead, usableRecords, issues };
}

function clarification(mode: QueryResponse['mode'], sourceLabel: string, now: Date, boards: BoardData[]): QueryResponse {
  return {
    mode, sourceLabel, generatedAt: now.toISOString(), periodLabel: 'Not set', filters: [],
    answer: { eyebrow: 'One detail needed', headline: 'What should I compare?', summary: 'I can compare sectors, periods, owners, deal stages, or delivery health—but I need the comparison dimension first.' },
    metrics: [], insights: [], actions: [], quality: { score: 100, recordsRead: boards.reduce((sum, board) => sum + board.rows.length, 0), usableRecords: boards.reduce((sum, board) => sum + board.rows.length, 0), issues: [] },
    clarification: { question: 'Which comparison would be useful?', suggestions: ['Compare sectors this quarter', 'Compare pipeline vs last quarter', 'Compare delivery risk by owner'] },
    boardMeta: boards.map((board) => ({ id: board.id, name: board.name, rows: board.rows.length })),
  };
}

export function analyzeBoards(query: string, boards: BoardData[], mode: QueryResponse['mode'], now = new Date()): QueryResponse {
  const dealsBoard = boards.find((board) => board.kind === 'deals');
  const ordersBoard = boards.find((board) => board.kind === 'work_orders');
  if (!dealsBoard || !ordersBoard) throw new Error('Both a Deals board and a Work Orders board are required.');
  if (/^(compare|compare them|which one|what about that)[ ?]*$/i.test(query.trim())) return clarification(mode, 'Live monday.com boards', now, boards);
  const deals = normalizeDeals(dealsBoard);
  const orders = normalizeWorkOrders(ordersBoard);
  const recordsRead = boards.reduce((sum, board) => sum + board.rows.length, 0);
  const quality = qualityReport(deals, orders, recordsRead);
  const period = queryPeriod(query, now);
  const sector = detectSector(query, [...deals.map((deal) => deal.sector), ...orders.map((order) => order.sector)]);
  const q = key(query);
  const leadership = /leadership|board update|weekly update|exec|brief|how are we doing|overall/.test(q);
  const dataHealth = /data health|data quality|data confidence|missing data|completeness|incomplete data|quality issues|data issues/.test(q);
  const workforce = /\bworkers?\b|workforce|manpower|headcount|crew size|staffing|\bemployees?\b/.test(q);
  const receivables = /receivable|accounts receivable|outstanding payment|customer dues|collections? due/.test(q);
  const operations = /work order|delivery|project|execution|operational|operation|at risk|overdue|delay/.test(q);
  const revenue = /revenue|booked|closed won|won deals|sales made/.test(q) && !/pipeline/.test(q);
  const sectorComparison = /sector|industry|vertical/.test(q) && /compare|performance|performing|best|strongest|which/.test(q) && !sector;
  const pipeline = /pipeline|\bdeals?\b|opportunit|forecast|sales funnel|coverage/.test(q);
  const recency = /recent|latest|updated|stale|freshness|last touched|last changed/.test(q);
  const intent = leadership ? 'leadership' : dataHealth ? 'data_health' : workforce ? 'workforce' : receivables ? 'receivables' : operations ? 'operations' : revenue ? 'revenue' : sectorComparison ? 'sector' : pipeline ? 'pipeline' : recency ? 'recency' : 'explore';
  const sourceLabel = 'Live monday.com boards';
  const snapshotLabel = ['workforce', 'receivables', 'operations', 'data_health', 'recency', 'explore'].includes(intent) ? 'Current snapshot' : period.label;
  const filters = [snapshotLabel, ...(sector ? [`${sector} sector`] : [])];
  const boardMeta = boards.map((board) => ({ id: board.id, name: board.name, rows: board.rows.length }));
  let answer: QueryResponse['answer'];
  let metrics: Metric[] = [];
  let insights: Insight[] = [];
  let actions: string[] = [];
  let breakdown: QueryResponse['breakdown'];
  let leadershipBrief: string | undefined;

  const relevantDeals = deals.filter((deal) => !sector || deal.sector === sector);
  const relevantOrders = orders.filter((order) => !sector || order.sector === sector);

  if (intent === 'data_health') {
    const coverage = [
      { label: 'Deal value', complete: deals.filter((deal) => deal.amount.value !== null).length, total: deals.length },
      { label: 'Expected close date', complete: deals.filter((deal) => deal.closeDate).length, total: deals.length },
      { label: 'Deal sector', complete: deals.filter((deal) => deal.sector).length, total: deals.length },
      { label: 'Probable end date', complete: orders.filter((order) => order.dueDate).length, total: orders.length },
      { label: 'Execution status', complete: orders.filter((order) => order.status).length, total: orders.length },
      { label: 'Work-order value', complete: orders.filter((order) => order.value.value !== null).length, total: orders.length },
      { label: 'Receivables', complete: orders.filter((order) => order.receivable.value !== null).length, total: orders.length },
      { label: 'Client identity', complete: [...deals, ...orders].filter((record) => record.client).length, total: deals.length + orders.length },
    ];
    const warningCount = quality.issues.filter((issue) => issue.severity !== 'info').length;
    const biggest = [...quality.issues].sort((a, b) => b.count - a.count)[0];
    answer = {
      eyebrow: 'Data health · live monday.com boards',
      headline: `${quality.score}% data-quality score across ${quality.usableRecords} usable records.`,
      summary: biggest ? `${quality.recordsRead} rows were retrieved and ${quality.recordsRead - quality.usableRecords} were excluded as import artifacts or incomplete records. The largest remaining gap is ${biggest.label.toLowerCase()} across ${biggest.count} records.` : 'The fields required by the supported metrics are sufficiently complete.',
    };
    metrics = [
      { label: 'Confidence score', value: `${quality.score}%`, detail: `${quality.issues.length} caveat types`, tone: quality.score >= 80 ? 'good' : quality.score >= 60 ? 'warn' : 'risk' },
      { label: 'Rows retrieved', value: String(quality.recordsRead), detail: `${deals.length} usable deals · ${orders.length} usable work orders`, tone: 'neutral' },
      { label: 'Material gaps', value: String(warningCount), detail: 'Warning or critical caveat types', tone: warningCount ? 'warn' : 'good' },
      { label: 'Usable records', value: String(quality.usableRecords), detail: `${quality.recordsRead - quality.usableRecords} retrieved rows excluded or incomplete`, tone: 'neutral' },
    ];
    breakdown = { title: 'Core field coverage', items: coverage.map((item, index) => ({ label: item.label, value: item.total ? item.complete / item.total * 100 : 0, display: `${percent(item.total ? item.complete / item.total : 0)} · ${item.complete}/${item.total}`, tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
    insights = quality.issues.slice().sort((a, b) => b.count - a.count).slice(0, 5).map((issue) => ({ title: `${issue.count} · ${issue.label}`, detail: issue.detail, tone: issue.severity === 'critical' ? 'risk' : issue.severity === 'warning' ? 'watch' : 'neutral' }));
    if (!insights.length) insights = [{ title: 'No material gaps detected', detail: 'All core fields needed for the current metrics are present.', tone: 'good' }];
    actions = quality.issues.slice().sort((a, b) => b.count - a.count).slice(0, 3).map((issue) => `Resolve “${issue.label}” for the ${issue.count} affected ${issue.count === 1 ? 'record' : 'records'}.`);
  } else if (intent === 'recency') {
    const records = [
      ...deals.map((deal) => ({ name: deal.name, kind: 'Deal', owner: deal.owner, status: deal.stage, updated: deal.updatedDate })),
      ...orders.map((order) => ({ name: order.name, kind: 'Work order', owner: order.owner, status: order.status, updated: order.updatedDate })),
    ];
    const dated = records.filter((record): record is typeof record & { updated: Date } => Boolean(record.updated)).sort((a, b) => b.updated.getTime() - a.updated.getTime());
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const recentlyUpdated = dated.filter((record) => record.updated >= thirtyDaysAgo);
    const stale = dated.filter((record) => record.updated < thirtyDaysAgo);
    const latest = dated[0];
    answer = { eyebrow: 'Board freshness · both sources', headline: latest ? `The latest board activity was ${latest.updated.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}.` : 'No usable update timestamps were returned.', summary: `${recentlyUpdated.length} records were updated in the last 30 days; ${stale.length} are older and ${records.length - dated.length} have no usable update timestamp. Update timestamps show activity, not field-level change history.` };
    metrics = [
      { label: 'Updated in 30 days', value: String(recentlyUpdated.length), detail: 'Across both boards', tone: recentlyUpdated.length ? 'good' : 'warn' },
      { label: 'Older than 30 days', value: String(stale.length), detail: 'Potentially stale', tone: stale.length ? 'warn' : 'good' },
      { label: 'Timestamp missing', value: String(records.length - dated.length), detail: 'Freshness unknown', tone: records.length - dated.length ? 'warn' : 'good' },
    ];
    insights = dated.slice(0, 6).map((record) => ({ title: record.name, detail: `${record.kind} · ${record.status ?? 'status missing'} · ${record.owner ?? 'owner missing'} · updated ${record.updated.toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`, tone: 'neutral' }));
    actions = stale.length ? ['Review the oldest active records and confirm whether their stage, owner, and timing are still current.'] : ['Board activity is recent; continue the current update cadence.'];
  } else if (intent === 'explore') {
    const asksClients = /\bclients?\b|\bcustomers?\b|\baccounts?\b/.test(q);
    const asksOwners = /\bowners?\b|sales reps?|account executives?|project leads?|\bmanagers?\b|responsible/.test(q);
    const asksSectors = /\bsectors?\b|\bindustries\b|\bverticals?\b/.test(q);
    const recordSearchTokens = meaningfulTokens(query).filter((token) => !['record', 'records', 'row', 'rows', 'item', 'items'].includes(token));
    const asksRecords = /\brecords?\b|\brows?\b|\bitems?\b/.test(q) && recordSearchTokens.length === 0;
    if (asksRecords) {
      answer = { eyebrow: 'Source inventory · both boards', headline: `${quality.recordsRead} board records are available.`, summary: `${deals.length} come from the Deals board and ${orders.length} come from Work Orders. A record count is not a count of deals in-period, clients, projects, or people.` };
      metrics = [
        { label: 'All records', value: String(quality.recordsRead), detail: 'Current source snapshot', tone: 'neutral' },
        { label: 'Deal records', value: String(deals.length), detail: dealsBoard.name, tone: 'neutral' },
        { label: 'Work-order records', value: String(orders.length), detail: ordersBoard.name, tone: 'neutral' },
        { label: 'Structurally readable', value: String(quality.usableRecords), detail: `${percent(quality.usableRecords / Math.max(1, quality.recordsRead))} contain a core field`, tone: 'good' },
      ];
      breakdown = { title: 'Records by source', items: [{ label: 'Deals', value: deals.length, display: String(deals.length), tone: 'green' }, { label: 'Work orders', value: orders.length, display: String(orders.length), tone: 'gold' }] };
      insights = [{ title: 'Count definitions stay separate', detail: 'Rows are source records; workforce, client, active-order, and in-period deal counts use their own business rules.', tone: 'neutral' }];
      actions = ['Ask for a business entity—such as active deals, unique clients, workers, or work orders—to get the decision-relevant count.'];
    } else if (asksSectors) {
      const sectors = canonicalNames([...deals.map((deal) => deal.sector), ...orders.map((order) => order.sector)]);
      const sectorStats = sectors.map((name) => ({ name, deals: deals.filter((deal) => key(deal.sector ?? '') === key(name)).length, orders: orders.filter((order) => key(order.sector ?? '') === key(name)).length })).sort((a, b) => (b.deals + b.orders) - (a.deals + a.orders));
      answer = { eyebrow: 'Sector inventory · both boards', headline: `${sectors.length} normalized sectors are represented.`, summary: `Sector variants are canonicalized before counting. ${sectorStats.filter((item) => item.deals && item.orders).length} sectors appear on both the Deals and Work Orders boards.` };
      metrics = [
        { label: 'Distinct sectors', value: String(sectors.length), detail: 'Normalized names', tone: 'neutral' },
        { label: 'On both boards', value: String(sectorStats.filter((item) => item.deals && item.orders).length), detail: 'Commercial + delivery', tone: 'good' },
        { label: 'Deals unclassified', value: String(deals.filter((deal) => !deal.sector).length), detail: 'Sector missing', tone: deals.some((deal) => !deal.sector) ? 'warn' : 'good' },
        { label: 'Orders unclassified', value: String(orders.filter((order) => !order.sector).length), detail: 'Sector missing', tone: orders.some((order) => !order.sector) ? 'warn' : 'good' },
      ];
      breakdown = { title: 'Records by sector', items: sectorStats.slice(0, 8).map((item, index) => ({ label: item.name, value: item.deals + item.orders, display: `${item.deals} deals · ${item.orders} orders`, tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
      insights = sectorStats.slice(0, 5).map((item) => ({ title: item.name, detail: `${item.deals + item.orders} total records across commercial and delivery.`, tone: item.deals && item.orders ? 'good' : 'neutral' }));
      actions = deals.some((deal) => !deal.sector) || orders.some((order) => !order.sector) ? ['Classify unassigned records before using sector totals for leadership reporting.'] : ['Sector coverage is complete in the current snapshot.'];
    } else if (asksClients) {
      const clientNames = canonicalNames([...relevantDeals.map((deal) => deal.client), ...relevantOrders.map((order) => order.client)]);
      const clientStats = clientNames.map((name) => ({
        name,
        deals: relevantDeals.filter((deal) => key(deal.client ?? '') === key(name)).length,
        orders: relevantOrders.filter((order) => key(order.client ?? '') === key(name)).length,
      })).sort((a, b) => (b.deals + b.orders) - (a.deals + a.orders));
      answer = { eyebrow: `${sector ?? 'Company'} clients · both boards`, headline: `${clientNames.length} distinct client names are present.`, summary: `This count normalizes capitalization and spacing but does not merge materially different aliases. ${clientStats.filter((client) => client.deals && client.orders).length} clients appear on both boards.` };
      metrics = [
        { label: 'Distinct clients', value: String(clientNames.length), detail: sector ? `${sector} records` : 'Across both boards', tone: 'neutral' },
        { label: 'On both boards', value: String(clientStats.filter((client) => client.deals && client.orders).length), detail: 'Commercial + delivery', tone: 'good' },
        { label: 'Deals missing client', value: String(relevantDeals.filter((deal) => !deal.client).length), detail: 'Identity unavailable', tone: relevantDeals.some((deal) => !deal.client) ? 'warn' : 'good' },
        { label: 'Orders missing client', value: String(relevantOrders.filter((order) => !order.client).length), detail: 'Identity unavailable', tone: relevantOrders.some((order) => !order.client) ? 'warn' : 'good' },
      ];
      breakdown = { title: 'Most represented clients', items: clientStats.slice(0, 8).map((client, index) => ({ label: client.name, value: client.deals + client.orders, display: `${client.deals} deals · ${client.orders} orders`, tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
      insights = clientStats.slice(0, 5).map((client) => ({ title: client.name, detail: `${client.deals} deal ${client.deals === 1 ? 'record' : 'records'} and ${client.orders} work-order ${client.orders === 1 ? 'record' : 'records'}.`, tone: client.deals && client.orders ? 'good' : 'neutral' }));
      actions = relevantDeals.some((deal) => !deal.client) || relevantOrders.some((order) => !order.client) ? ['Fill missing client names and standardize aliases before relying on cross-board client totals.'] : ['Client identity coverage is complete across the current snapshot.'];
    } else if (asksOwners) {
      const ownerNames = canonicalNames([...relevantDeals.map((deal) => deal.owner), ...relevantOrders.map((order) => order.owner)]);
      const ownerStats = ownerNames.map((name) => ({ name, deals: relevantDeals.filter((deal) => key(deal.owner ?? '') === key(name)).length, orders: relevantOrders.filter((order) => key(order.owner ?? '') === key(name)).length })).sort((a, b) => (b.deals + b.orders) - (a.deals + a.orders));
      answer = { eyebrow: `${sector ?? 'Company'} ownership · both boards`, headline: `${ownerNames.length} distinct owners are assigned.`, summary: `${ownerStats.filter((owner) => owner.deals && owner.orders).length} owners appear across both commercial and delivery records. Missing owners remain excluded.` };
      metrics = [
        { label: 'Distinct owners', value: String(ownerNames.length), detail: 'Normalized name count', tone: 'neutral' },
        { label: 'Cross-functional', value: String(ownerStats.filter((owner) => owner.deals && owner.orders).length), detail: 'Present on both boards', tone: 'neutral' },
        { label: 'Unowned deals', value: String(relevantDeals.filter((deal) => !deal.owner).length), detail: 'Needs assignment', tone: relevantDeals.some((deal) => !deal.owner) ? 'warn' : 'good' },
        { label: 'Unowned work orders', value: String(relevantOrders.filter((order) => !order.owner).length), detail: 'Needs assignment', tone: relevantOrders.some((order) => !order.owner) ? 'warn' : 'good' },
      ];
      breakdown = { title: 'Records by owner', items: ownerStats.slice(0, 8).map((owner, index) => ({ label: owner.name, value: owner.deals + owner.orders, display: `${owner.deals} deals · ${owner.orders} orders`, tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
      insights = ownerStats.slice(0, 5).map((owner) => ({ title: owner.name, detail: `${owner.deals + owner.orders} total assigned records across sales and delivery.`, tone: 'neutral' }));
      actions = relevantDeals.some((deal) => !deal.owner) || relevantOrders.some((order) => !order.owner) ? ['Assign an accountable owner to every active commercial and delivery record.'] : ['Ownership coverage is complete in the current snapshot.'];
    } else {
      const tokens = meaningfulTokens(query).filter((token) => !['record', 'records', 'row', 'rows', 'item', 'items'].includes(token));
      const rawRecords = boards.flatMap((board) => board.rows.map((row) => ({ board, row, searchable: key(`${row.name} ${Object.entries(row.values).map(([title, value]) => `${title} ${value}`).join(' ')}`) })));
      const matches = rawRecords.map((record) => ({ ...record, score: tokens.filter((token) => record.searchable.includes(token)).length })).filter((record) => record.score > 0).sort((a, b) => b.score - a.score);
      if (!tokens.length || !matches.length) {
        return {
          mode, sourceLabel, generatedAt: now.toISOString(), periodLabel: snapshotLabel, filters,
          answer: { eyebrow: 'Clarify the business metric', headline: 'I need one more detail to answer that accurately.', summary: `I searched ${deals.length} deal rows and ${orders.length} work-order rows and found no reliable match. I will not substitute an unrelated pipeline answer.` },
          metrics: [], insights: [], actions: [], quality,
          clarification: { question: sector ? `What would you like to know about ${sector}?` : 'Which board measure or record should I look for?', suggestions: sector ? [`Show ${sector} pipeline this quarter`, `Show ${sector} delivery risk`, `How many workers are assigned to ${sector}?`] : ['How many clients are there?', 'Who owns the most records?', 'Show records updated recently'] },
          boardMeta,
        };
      }
      const dealMap = new Map(deals.map((deal) => [deal.id, deal]));
      const orderMap = new Map(orders.map((order) => [order.id, order]));
      const dealMatches = matches.filter((match) => match.board.kind === 'deals');
      const orderMatches = matches.filter((match) => match.board.kind === 'work_orders');
      answer = { eyebrow: 'Board search · relevant live records', headline: `${matches.length} relevant ${matches.length === 1 ? 'record was' : 'records were'} found.`, summary: `I searched names and column values across both boards for ${tokens.map((token) => `“${token}”`).join(', ')}. Results are ranked by the number of query terms matched.` };
      metrics = [
        { label: 'Relevant records', value: String(matches.length), detail: `${Math.min(matches.length, 6)} shown below`, tone: 'neutral' },
        { label: 'Deal matches', value: String(dealMatches.length), detail: dealsBoard.name, tone: 'neutral' },
        { label: 'Work-order matches', value: String(orderMatches.length), detail: ordersBoard.name, tone: 'neutral' },
        { label: 'Rows searched', value: String(rawRecords.length), detail: 'Names + all returned columns', tone: 'neutral' },
      ];
      insights = matches.slice(0, 6).map((match) => {
        const deal = dealMap.get(match.row.id);
        const order = orderMap.get(match.row.id);
        return deal
          ? { title: deal.name, detail: `Deal · ${deal.client ?? 'client missing'} · ${deal.sector ?? 'sector missing'} · ${deal.stage ?? 'stage missing'} · ${deal.amount.value === null ? 'value missing' : formatMoney(deal.amount.value, deal.amount.currency)}`, tone: 'neutral' as const }
          : { title: order?.name ?? match.row.name, detail: `Work order · ${order?.client ?? 'client missing'} · ${order?.sector ?? 'sector missing'} · ${order?.status ?? 'status missing'} · ${order?.owner ?? 'owner missing'}`, tone: 'neutral' as const };
      });
      breakdown = { title: 'Matches by source', items: [{ label: 'Deals', value: dealMatches.length, display: String(dealMatches.length), tone: 'green' }, { label: 'Work orders', value: orderMatches.length, display: String(orderMatches.length), tone: 'gold' }] };
      actions = matches.length > 6 ? [`Refine the question with a client, owner, sector, or status to narrow the remaining ${matches.length - 6} matches.`] : ['Ask a follow-up about any matched client, owner, sector, or status.'];
    }
  } else if (intent === 'workforce') {
    const active = relevantOrders.filter((order) => !isComplete(order.status));
    const reported = active.filter((order) => order.workerCount !== null);
    const totalWorkers = reported.reduce((sum, order) => sum + (order.workerCount ?? 0), 0);
    const missing = active.length - reported.length;
    const largest = [...reported].sort((a, b) => (b.workerCount ?? 0) - (a.workerCount ?? 0))[0];
    const average = reported.length ? totalWorkers / reported.length : 0;
    answer = {
      eyebrow: `${sector ?? 'Company'} workforce · current board snapshot`,
      headline: reported.length ? `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(totalWorkers)} worker assignments are reported.` : 'Worker headcount is not available in the detected columns.',
      summary: reported.length
        ? `The total covers ${reported.length} active work ${reported.length === 1 ? 'order' : 'orders'}${sector ? ` in ${sector}` : ''}. It sums board-level assignments and may double-count people shared across work orders; it is not a de-duplicated employee headcount.`
        : `I read ${active.length} active work ${active.length === 1 ? 'order' : 'orders'}, but found no recognized worker-count field. I did not use the number of board rows as a proxy for people.`,
    };
    metrics = reported.length ? [
      { label: 'Reported workforce', value: new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(totalWorkers), detail: `${reported.length} active orders reporting`, tone: 'neutral' },
      { label: 'Reporting coverage', value: percent(active.length ? reported.length / active.length : 0), detail: `${missing} active orders missing count`, tone: missing ? 'warn' : 'good' },
      { label: 'Average crew', value: average.toFixed(average % 1 ? 1 : 0), detail: 'Per reporting active order', tone: 'neutral' },
      { label: 'Largest crew', value: String(largest?.workerCount ?? 0), detail: largest?.name ?? 'No reported crews', tone: 'neutral' },
    ] : [
      { label: 'Active work orders', value: String(active.length), detail: 'Rows are not worker headcount', tone: 'neutral' },
      { label: 'Worker fields found', value: '0', detail: 'No recognized count column', tone: 'warn' },
    ];
    if (reported.length) {
      const groups = new Map<string, number>();
      reported.forEach((order) => groups.set(order.sector ?? 'Unclassified', (groups.get(order.sector ?? 'Unclassified') ?? 0) + (order.workerCount ?? 0)));
      const ranked = sector
        ? reported.map((order) => [order.name, order.workerCount ?? 0] as const).sort((a, b) => b[1] - a[1])
        : [...groups.entries()].sort((a, b) => b[1] - a[1]);
      breakdown = { title: sector ? 'Workers by work order' : 'Worker assignments by sector', items: ranked.slice(0, 8).map(([label, value], index) => ({ label, value, display: new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value), tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
      insights = reported.slice().sort((a, b) => (b.workerCount ?? 0) - (a.workerCount ?? 0)).slice(0, 3).map((order) => ({ title: order.name, detail: `${order.workerCount} reported workers · ${order.sector ?? 'sector missing'} · ${order.status ?? 'status missing'}`, tone: 'neutral' }));
      actions = [
        ...(missing ? [`Add worker counts to ${missing} active work ${missing === 1 ? 'order' : 'orders'} before using this as a capacity view.`] : []),
        'Use a worker ID or roster board if leadership needs unique employee headcount rather than summed assignments.',
      ];
    } else {
      insights = [{ title: 'No row-count substitution', detail: `${orders.length} work-order rows were read, but a work order is not the same thing as a worker.`, tone: 'watch' }];
      actions = ['Add a Numbers column named “Worker count”, “Assigned workers”, or “Manpower” to the Work Orders board.'];
    }
  } else if (intent === 'pipeline') {
    const datedActive = relevantDeals.filter((deal) => isActiveDeal(deal) && inPeriod(deal.closeDate, period) && deal.amount.value !== null);
    const undatedValued = relevantDeals.filter((deal) => isActiveDeal(deal) && !deal.closeDate && deal.amount.value !== null);
    const usingUndatedFallback = datedActive.length === 0 && undatedValued.length > 0;
    const active = usingUndatedFallback ? undatedValued : datedActive;
    const currency = dominantCurrency(active.map((deal) => deal.amount));
    const total = sumMoney(active.map((deal) => deal.amount), currency);
    const weighted = active.reduce((sum, deal) => sum + (deal.amount.currency === currency ? (deal.amount.value ?? 0) * stageProbability(deal) : 0), 0);
    const missingTiming = relevantDeals.filter((deal) => isActiveDeal(deal) && !deal.closeDate).length;
    const top = [...active].sort((a, b) => (b.amount.value ?? 0) - (a.amount.value ?? 0))[0];
    const concentration = total > 0 && top ? (top.amount.value ?? 0) / total : 0;
    const qualifier = usingUndatedFallback ? 'has value, but no reliable timing' : active.length === 0 ? 'has no usable opportunities' : missingTiming ? 'has momentum, but visibility is incomplete' : concentration > .5 ? 'is credible, but concentrated' : weighted / Math.max(total, 1) > .55 ? 'looks healthy' : 'needs progression';
    answer = {
      eyebrow: `${sector ?? 'Company'} pipeline · ${period.label}`,
      headline: `${sector ?? 'The'} pipeline ${qualifier}.`,
      summary: usingUndatedFallback
        ? `No valued opportunities have usable close dates inside ${period.label}, so I cannot call this period coverage. However, ${active.length} undated active ${active.length === 1 ? 'deal carries' : 'deals carry'} ${formatMoney(total, currency)} unweighted and ${formatMoney(weighted, currency)} probability-adjusted.`
        : active.length ? `${active.length} active ${active.length === 1 ? 'deal is' : 'deals are'} scheduled to close in ${period.label}, worth ${formatMoney(total, currency)} unweighted and ${formatMoney(weighted, currency)} probability-adjusted.` : `I found no active deals with usable value and a close date inside ${period.label}${sector ? ` for ${sector}` : ''}, and no valued undated opportunities to use as a fallback.`,
    };
    metrics = [
      { label: usingUndatedFallback ? 'Undated open pipeline' : 'Open pipeline', value: formatMoney(total, currency), detail: usingUndatedFallback ? `${active.length} opportunities; period unknown` : `${active.length} dated opportunities`, tone: total && !usingUndatedFallback ? 'neutral' : 'warn' },
      { label: usingUndatedFallback ? 'Indicative weighted value' : 'Weighted forecast', value: formatMoney(weighted, currency), detail: usingUndatedFallback ? 'Not a period forecast' : `${percent(total ? weighted / total : 0)} of gross pipeline`, tone: total && !usingUndatedFallback && weighted / total >= .5 ? 'good' : 'warn' },
      { label: 'Largest deal share', value: percent(concentration), detail: top?.name ?? 'No usable deals', tone: concentration > .5 ? 'warn' : 'good' },
      { label: 'Undated active deals', value: String(missingTiming), detail: 'Not included in this period', tone: missingTiming ? 'risk' : 'good' },
    ];
    const stageGroups = new Map<string, number>();
    active.forEach((deal) => stageGroups.set(clean(deal.stage) ?? 'Unknown', (stageGroups.get(clean(deal.stage) ?? 'Unknown') ?? 0) + (deal.amount.value ?? 0)));
    breakdown = { title: usingUndatedFallback ? 'Undated pipeline by stage' : 'Pipeline by stage', items: [...stageGroups.entries()].sort((a, b) => b[1] - a[1]).map(([label, value], index): Breakdown => ({ label, value, display: formatMoney(value, currency), tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
    if (top) insights.push({ title: concentration > .5 ? 'Concentration risk' : 'Pipeline is diversified', detail: `${top.name} represents ${percent(concentration)} of period pipeline.`, tone: concentration > .5 ? 'watch' : 'good' });
    const lateStage = active.filter((deal) => /negotiat|commercial|legal|proposal/.test(key(deal.stage ?? '')));
    insights.push({ title: `${lateStage.length} late-stage ${lateStage.length === 1 ? 'deal' : 'deals'}`, detail: lateStage.length ? `${formatMoney(sumMoney(lateStage.map((deal) => deal.amount), currency), currency)} is at proposal or later.` : 'No opportunities have reached proposal or later.', tone: lateStage.length ? 'good' : 'watch' });
    const deliveryRisks = relevantOrders.filter((order) => !isComplete(order.status) && isAtRisk(order));
    if (deliveryRisks.length) insights.push({ title: 'Delivery context matters', detail: `${deliveryRisks.length} ${sector ?? ''} work ${deliveryRisks.length === 1 ? 'order is' : 'orders are'} already flagged at risk, which may constrain new commitments.`, tone: 'risk' });
    actions = [
      ...(top && concentration > .5 ? [`Create a downside plan for ${top.name}; it carries more than half of the period pipeline.`] : []),
      ...(missingTiming ? [`Assign close dates to ${missingTiming} active ${missingTiming === 1 ? 'deal' : 'deals'} before the next forecast review.`] : []),
      ...(lateStage.length ? [`Focus the next sales review on converting the ${lateStage.length} late-stage ${lateStage.length === 1 ? 'opportunity' : 'opportunities'}.`] : ['Move at least one qualified opportunity to proposal stage.']),
    ];
  } else if (intent === 'receivables') {
    const reporting = relevantOrders.filter((order) => order.receivable.value !== null);
    const currency = dominantCurrency(reporting.map((order) => order.receivable));
    const totalReceivable = sumMoney(reporting.map((order) => order.receivable), currency);
    const outstanding = reporting.filter((order) => order.receivable.currency === currency && (order.receivable.value ?? 0) > 0);
    const ranked = [...outstanding].sort((a, b) => (b.receivable.value ?? 0) - (a.receivable.value ?? 0));
    answer = {
      eyebrow: `${sector ?? 'Company'} receivables · current snapshot`,
      headline: `${formatMoney(totalReceivable, currency)} is recorded as receivable.`,
      summary: `${reporting.length} of ${relevantOrders.length} usable work orders report Amount Receivable; ${outstanding.length} carry a positive balance. Blank values are treated as unknown, never zero.`,
    };
    metrics = [
      { label: 'Total receivable', value: formatMoney(totalReceivable, currency), detail: `${outstanding.length} positive balances`, tone: totalReceivable > 0 ? 'warn' : 'good' },
      { label: 'Field coverage', value: percent(reporting.length / Math.max(1, relevantOrders.length)), detail: `${reporting.length}/${relevantOrders.length} usable work orders`, tone: reporting.length === relevantOrders.length ? 'good' : 'warn' },
      { label: 'Largest balance', value: ranked[0] ? formatMoney(ranked[0].receivable.value ?? 0, currency) : formatMoney(0, currency), detail: ranked[0]?.name ?? 'No positive balance', tone: ranked[0] ? 'risk' : 'good' },
    ];
    breakdown = { title: 'Largest receivables', items: ranked.slice(0, 8).map((order, index) => ({ label: order.name, value: order.receivable.value ?? 0, display: formatMoney(order.receivable.value ?? 0, currency), tone: (['coral', 'gold', 'slate', 'green'] as const)[index % 4] })) };
    insights = ranked.slice(0, 3).map((order) => ({ title: order.name, detail: `${order.client ?? 'Customer missing'} · ${formatMoney(order.receivable.value ?? 0, currency)} receivable`, tone: 'watch' }));
    if (!insights.length) insights = [{ title: 'No positive receivables', detail: 'No usable work order currently carries a positive receivable balance.', tone: 'good' }];
    actions = ranked.length ? [`Prioritize collection follow-up on ${ranked.slice(0, 2).map((order) => order.name).join(' and ')}.`] : ['Keep receivables current and review blank values separately from zero balances.'];
  } else if (intent === 'operations') {
    const active = relevantOrders.filter((order) => !isComplete(order.status));
    const atRisk = active.filter(isAtRisk);
    const overdue = active.filter((order) => order.dueDate && order.dueDate < now);
    const completed = relevantOrders.filter((order) => isComplete(order.status));
    const ongoing = active.filter((order) => /ongoing|executed until current month|in progress|working|partial completed/.test(key(order.status ?? '')));
    const notStarted = active.filter((order) => /not started|not yet started|planning/.test(key(order.status ?? '')));
    const paused = active.filter((order) => /pause|stuck|struck/.test(key(order.status ?? '')));
    const currency = dominantCurrency(active.map((order) => order.value));
    const valueAtRisk = sumMoney(atRisk.map((order) => order.value), currency);
    answer = {
      eyebrow: `${sector ?? 'Company'} delivery · as of ${now.toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`,
      headline: atRisk.length ? `${atRisk.length} active ${atRisk.length === 1 ? 'work order needs' : 'work orders need'} intervention.` : 'Delivery is currently on track.',
      summary: `${active.length} work orders are active${sector ? ` in ${sector}` : ''}; ${completed.length} are completed, ${ongoing.length} are ongoing, and ${atRisk.length} need intervention.`,
    };
    metrics = [
      { label: 'Active work orders', value: String(active.length), detail: `${orders.filter((order) => order.status).length} report execution status`, tone: 'neutral' },
      { label: 'At risk', value: String(atRisk.length), detail: `${formatMoney(valueAtRisk, currency)} delivery value`, tone: atRisk.length ? 'risk' : 'good' },
      { label: 'Completed', value: String(completed.length), detail: 'Execution status is completed', tone: completed.length ? 'good' : 'neutral' },
      { label: 'Overdue', value: String(overdue.length), detail: 'Past due and not complete', tone: overdue.length ? 'risk' : 'good' },
    ];
    breakdown = { title: 'Execution status', items: [
      { label: 'Completed', value: completed.length, display: String(completed.length), tone: 'green' },
      { label: 'Ongoing / current month executed', value: ongoing.length, display: String(ongoing.length), tone: 'slate' },
      { label: 'Not started', value: notStarted.length, display: String(notStarted.length), tone: 'gold' },
      { label: 'Paused / stuck', value: paused.length, display: String(paused.length), tone: 'coral' },
    ] };
    atRisk.slice(0, 3).forEach((order) => insights.push({ title: order.name, detail: `${order.status ?? 'Status missing'}${order.explicitRisk ? ` · ${order.explicitRisk}` : ''}${order.dueDate ? ` · due ${order.dueDate.toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : ''}`, tone: 'risk' }));
    if (!atRisk.length) insights.push({ title: 'No explicit red flags', detail: 'No active work orders are marked delayed, blocked, at risk, red, or critical.', tone: 'good' });
    actions = atRisk.length ? atRisk.slice(0, 2).map((order) => `Confirm recovery owner and next milestone for ${order.name}.`) : ['Keep the current delivery cadence and review amber flags weekly.'];
  } else if (intent === 'revenue') {
    const won = relevantDeals.filter((deal) => isWonDeal(deal) && inPeriod(deal.actualCloseDate ?? deal.closeDate, period) && deal.amount.value !== null);
    const currency = dominantCurrency(won.map((deal) => deal.amount));
    const booked = sumMoney(won.map((deal) => deal.amount), currency);
    const active = relevantDeals.filter((deal) => isActiveDeal(deal) && inPeriod(deal.closeDate, period) && deal.amount.value !== null);
    const weighted = active.reduce((sum, deal) => sum + (deal.amount.currency === currency ? (deal.amount.value ?? 0) * stageProbability(deal) : 0), 0);
    answer = { eyebrow: `${sector ?? 'Company'} revenue · ${period.label}`, headline: won.length ? `${formatMoney(booked, currency)} is booked in ${period.label}.` : `No closed-won revenue is dated in ${period.label}.`, summary: `${won.length} ${won.length === 1 ? 'deal' : 'deals'} closed won. The remaining period pipeline contributes ${formatMoney(weighted, currency)} on a probability-weighted basis.` };
    metrics = [
      { label: 'Booked revenue', value: formatMoney(booked, currency), detail: `${won.length} won ${won.length === 1 ? 'deal' : 'deals'}`, tone: booked ? 'good' : 'warn' },
      { label: 'Weighted upside', value: formatMoney(weighted, currency), detail: `${active.length} active opportunities`, tone: weighted ? 'neutral' : 'warn' },
      { label: 'Closed-won count', value: String(won.length), detail: period.label, tone: won.length ? 'good' : 'warn' },
    ];
    insights = won.map((deal) => ({ title: deal.name, detail: `${deal.client ?? 'Client missing'} · ${formatMoney(deal.amount.value ?? 0, deal.amount.currency)}`, tone: 'good' }));
    actions = active.length ? ['Protect the booked base and prioritize the highest-probability open opportunities.'] : ['Rebuild near-term coverage; no usable active opportunities remain in this period.'];
  } else if (intent === 'sector') {
    const datedActive = deals.filter((deal) => isActiveDeal(deal) && inPeriod(deal.closeDate, period) && deal.amount.value !== null);
    const undatedValued = deals.filter((deal) => isActiveDeal(deal) && !deal.closeDate && deal.amount.value !== null);
    const usingUndatedFallback = datedActive.length === 0 && undatedValued.length > 0;
    const active = usingUndatedFallback ? undatedValued : datedActive;
    const currency = dominantCurrency(active.map((deal) => deal.amount));
    const groups = new Map<string, { gross: number; weighted: number; count: number }>();
    active.filter((deal) => deal.amount.currency === currency).forEach((deal) => {
      const sectorName = deal.sector ?? 'Unclassified';
      const group = groups.get(sectorName) ?? { gross: 0, weighted: 0, count: 0 };
      group.gross += deal.amount.value ?? 0; group.weighted += (deal.amount.value ?? 0) * stageProbability(deal); group.count += 1; groups.set(sectorName, group);
    });
    const ranked = [...groups.entries()].sort((a, b) => b[1].weighted - a[1].weighted);
    const leader = ranked[0];
    answer = { eyebrow: `Sector performance · ${period.label}`, headline: leader ? `${leader[0]} leads ${usingUndatedFallback ? 'the undated' : 'the'} weighted pipeline.` : 'No usable sector pipeline is available.', summary: leader ? `${leader[0]} contributes ${formatMoney(leader[1].weighted, currency)} weighted across ${leader[1].count} active ${leader[1].count === 1 ? 'deal' : 'deals'}.${usingUndatedFallback ? ` Close dates are missing, so this is directional coverage—not ${period.label} performance.` : ''}` : 'Add sector, value, probability, and close-date data to compare performance.' };
    metrics = ranked.slice(0, 4).map(([label, group], index) => ({ label, value: formatMoney(group.weighted, currency), detail: `${formatMoney(group.gross, currency)} gross · ${group.count} ${group.count === 1 ? 'deal' : 'deals'}`, tone: index === 0 ? 'good' : 'neutral' }));
    breakdown = { title: usingUndatedFallback ? 'Undated weighted pipeline by sector' : 'Weighted pipeline by sector', items: ranked.map(([label, group], index) => ({ label, value: group.weighted, display: formatMoney(group.weighted, currency), tone: (['green', 'gold', 'coral', 'slate'] as const)[index % 4] })) };
    insights = ranked.slice(0, 3).map(([label, group], index) => ({ title: `${index + 1}. ${label}`, detail: `${percent(group.gross ? group.weighted / group.gross : 0)} weighted confidence.`, tone: index === 0 ? 'good' : 'neutral' }));
    actions = leader ? [...(usingUndatedFallback ? ['Assign close dates before presenting this as quarterly sector performance.'] : []), `Protect ${leader[0]} momentum while building coverage in the next two sectors.`] : ['Standardize sector values and close dates before the next pipeline review.'];
  } else {
    const valuedActiveDeals = deals.filter((deal) => isActiveDeal(deal) && deal.amount.value !== null);
    const periodDeals = valuedActiveDeals.filter((deal) => inPeriod(deal.closeDate, period));
    const outsidePeriodDeals = valuedActiveDeals.filter((deal) => !inPeriod(deal.closeDate, period));
    const outsideDatedDeals = outsidePeriodDeals.filter((deal) => deal.closeDate);
    const undatedDeals = outsidePeriodDeals.filter((deal) => !deal.closeDate);
    const currency = dominantCurrency([...valuedActiveDeals.map((deal) => deal.amount), ...deals.filter(isWonDeal).map((deal) => deal.amount)]);
    const pipeline = sumMoney(periodDeals.map((deal) => deal.amount), currency);
    const weighted = periodDeals.reduce((sum, deal) => sum + (deal.amount.currency === currency ? (deal.amount.value ?? 0) * stageProbability(deal) : 0), 0);
    const outsidePipeline = sumMoney(outsidePeriodDeals.map((deal) => deal.amount), currency);
    const won = deals.filter((deal) => isWonDeal(deal) && inPeriod(deal.actualCloseDate ?? deal.closeDate, period) && deal.amount.value !== null);
    const booked = sumMoney(won.map((deal) => deal.amount), currency);
    const activeOrders = orders.filter((order) => !isComplete(order.status));
    const riskOrders = activeOrders.filter(isAtRisk);
    const commercialHeadline = pipeline ? `${formatMoney(pipeline, currency)} is scheduled in ${period.label}.` : outsidePipeline ? `No pipeline is scheduled in ${period.label}; ${formatMoney(outsidePipeline, currency)} sits outside or is unassigned to the quarter.` : `No valued active pipeline is available for ${period.label}.`;
    answer = { eyebrow: `Leadership signal · ${period.label}`, headline: riskOrders.length ? `${commercialHeadline} Delivery risk also needs attention.` : commercialHeadline, summary: `${formatMoney(booked, currency)} is booked in-period, ${formatMoney(weighted, currency)} is in-period weighted upside, and ${riskOrders.length} of ${activeOrders.length} active work orders are flagged at risk.` };
    metrics = [
      { label: 'Booked revenue', value: formatMoney(booked, currency), detail: `${won.length} won ${won.length === 1 ? 'deal' : 'deals'}`, tone: booked ? 'good' : 'warn' },
      { label: `${period.label} pipeline`, value: formatMoney(pipeline, currency), detail: `${formatMoney(weighted, currency)} weighted · ${periodDeals.length} deals`, tone: pipeline ? 'neutral' : 'warn' },
      { label: 'Outside / unassigned', value: formatMoney(outsidePipeline, currency), detail: `${outsideDatedDeals.length} outside period · ${undatedDeals.length} undated`, tone: outsidePipeline ? 'warn' : 'good' },
      { label: 'Active delivery', value: String(activeOrders.length), detail: `${riskOrders.length} at risk`, tone: riskOrders.length ? 'warn' : 'good' },
    ];
    insights = [
      { title: 'Commercial', detail: periodDeals.length ? `${periodDeals.length} valued active deals are dated in-period; weighted conversion is ${percent(pipeline ? weighted / pipeline : 0)}.` : `${valuedActiveDeals.length} valued active deals total ${formatMoney(outsidePipeline, currency)}, but none are expected to close in ${period.label}; ${undatedDeals.length} lack an expected date.`, tone: pipeline ? 'good' : 'watch' },
      { title: 'Delivery', detail: riskOrders.length ? `${riskOrders.map((order) => order.name).slice(0, 2).join(' and ')} require recovery plans.` : 'No active work orders carry explicit red-risk signals.', tone: riskOrders.length ? 'risk' : 'good' },
      { title: 'Data quality', detail: quality.issues[0] ? `${quality.issues[0].label}: ${quality.issues[0].detail}` : 'Required fields are sufficiently complete for this update.', tone: quality.score >= 80 ? 'good' : 'watch' },
    ];
    actions = [
      ...(riskOrders.length ? [`Review recovery plans for ${riskOrders.slice(0, 2).map((order) => order.name).join(' and ')}.`] : []),
      ...(periodDeals.length ? ['Focus the sales review on late-stage conversion and close-date integrity.'] : outsideDatedDeals.length ? [`Revalidate expected close dates for ${outsideDatedDeals.length} valued active deals currently outside ${period.label}.`] : ['Rebuild in-period pipeline coverage.']),
      ...(undatedDeals.length ? [`Assign expected close dates to ${undatedDeals.length} valued active ${undatedDeals.length === 1 ? 'deal' : 'deals'}.`] : []),
      ...(quality.issues.length ? ['Close the highest-impact data gaps before circulating the update.'] : []),
    ];
    leadershipBrief = [
      `LEADERSHIP UPDATE — ${period.label}`,
      `Headline: ${answer.headline}`,
      `Commercial: ${formatMoney(booked, currency)} booked in-period; ${formatMoney(pipeline, currency)} ${period.label}-dated pipeline (${formatMoney(weighted, currency)} weighted); ${formatMoney(outsidePipeline, currency)} active pipeline sits outside the period or is undated.`,
      `Delivery: ${activeOrders.length} active work orders; ${riskOrders.length} at risk.`,
      `Decisions / asks: ${actions.join(' ') || 'No immediate escalation.'}`,
      `Data note: ${quality.score}% data-quality score; ${quality.recordsRead} rows retrieved and ${quality.usableRecords} usable; ${quality.issues.map((issue) => `${issue.count} ${issue.label.toLowerCase()}`).join(', ') || 'no material caveats'}.`,
    ].join('\n');
  }

  return { mode, sourceLabel, generatedAt: now.toISOString(), periodLabel: snapshotLabel, filters, answer, metrics, insights, actions, breakdown, quality, leadershipBrief, boardMeta };
}
