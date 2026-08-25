export type BoardRow = {
  id: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
  values: Record<string, string>;
};

export type BoardData = {
  id: string;
  name: string;
  kind: 'deals' | 'work_orders';
  rows: BoardRow[];
};

export type Money = { value: number | null; currency: string };

export type Deal = {
  id: string;
  name: string;
  client: string | null;
  sector: string | null;
  status: string | null;
  stage: string | null;
  owner: string | null;
  amount: Money;
  probability: number | null;
  closeDate: Date | null;
  actualCloseDate: Date | null;
  createdDate: Date | null;
  updatedDate: Date | null;
  dateAmbiguous: boolean;
};

export type WorkOrder = {
  id: string;
  name: string;
  client: string | null;
  sector: string | null;
  status: string | null;
  owner: string | null;
  value: Money;
  progress: number | null;
  receivable: Money;
  dueDate: Date | null;
  startDate: Date | null;
  updatedDate: Date | null;
  explicitRisk: string | null;
  workerCount: number | null;
  dateAmbiguous: boolean;
};
