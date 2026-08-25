export type DataMode = 'live';

export type Metric = {
  label: string;
  value: string;
  detail: string;
  tone?: 'neutral' | 'good' | 'warn' | 'risk';
};

export type Insight = {
  title: string;
  detail: string;
  tone: 'good' | 'watch' | 'risk' | 'neutral';
};

export type QualityIssue = {
  code: string;
  label: string;
  detail: string;
  count: number;
  severity: 'info' | 'warning' | 'critical';
};

export type Breakdown = {
  label: string;
  value: number;
  display: string;
  tone?: 'green' | 'coral' | 'gold' | 'slate';
};

export type QueryResponse = {
  mode: DataMode;
  sourceLabel: string;
  generatedAt: string;
  periodLabel: string;
  filters: string[];
  answer: {
    eyebrow: string;
    headline: string;
    summary: string;
  };
  metrics: Metric[];
  insights: Insight[];
  actions: string[];
  breakdown?: { title: string; items: Breakdown[] };
  quality: {
    score: number;
    recordsRead: number;
    usableRecords: number;
    issues: QualityIssue[];
  };
  leadershipBrief?: string;
  ai?: {
    provider: 'Groq';
    model: string;
    status: 'grounded' | 'fallback';
    interpretedQuery?: string;
  };
  explanation?: {
    title: string;
    body: string;
    implications: string[];
    followUps: string[];
  };
  clarification?: {
    question: string;
    suggestions: string[];
  };
  boardMeta: Array<{ id: string; name: string; rows: number }>;
};

export type LiveConnection = {
  token?: string;
  dealsBoardId?: string;
  workOrdersBoardId?: string;
};

export type QueryRequest = {
  query: string;
  connection?: LiveConnection;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
};

export type ConnectionResponse = {
  connected: true;
  readOnly: true;
  mondayApiVersion: string;
  boards: Array<{ id: string; name: string; kind: 'deals' | 'work_orders'; rows: number }>;
  connectedAt: string;
};
