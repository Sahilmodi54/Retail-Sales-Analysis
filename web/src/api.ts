import type { DocumentPickerAsset } from 'expo-document-picker';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:8000';

export type Filters = {
  region: string;
  category: string;
  segment: string;
};

export type Dashboard = {
  source: string;
  records: number;
  date_range: { start: string; end: string };
  kpis: {
    sales: number;
    profit: number;
    margin: number;
    orders: number;
    average_order_value: number;
    units: number;
  };
  filters: {
    regions: string[];
    categories: string[];
    segments: string[];
  };
};

export type ChatResponse = {
  answer: string;
  sources: { source: string; score: number }[];
  mode: string;
};

function filterQuery(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.region) params.set('region', filters.region);
  if (filters.category) params.set('category', filters.category);
  if (filters.segment) params.set('segment', filters.segment);
  return params.toString();
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail ?? `Request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

export async function fetchDashboard(filters: Filters): Promise<Dashboard> {
  const query = filterQuery(filters);
  return readJson<Dashboard>(
    await fetch(`${API_URL}/api/dashboard${query ? `?${query}` : ''}`),
  );
}

export function chartUrl(chart: string, filters: Filters): string {
  const query = filterQuery(filters);
  return `${API_URL}/api/charts/${chart}${query ? `?${query}` : ''}`;
}

export async function uploadCsv(asset: DocumentPickerAsset): Promise<string> {
  if (!asset.name.toLowerCase().endsWith('.csv')) {
    throw new Error('Choose a file with a .csv extension.');
  }
  if (asset.size !== undefined && asset.size > 25 * 1024 * 1024) {
    throw new Error('CSV exceeds the 25 MB upload limit.');
  }
  let file: Blob;
  if (asset.file) {
    file = asset.file;
  } else {
    const fileResponse = await fetch(asset.uri);
    if (!fileResponse.ok) throw new Error('Could not read the selected CSV.');
    file = await fileResponse.blob();
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('CSV exceeds the 25 MB upload limit.');
  }
  return readJson<{ message: string }>(
    await fetch(`${API_URL}/api/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/csv',
        'X-File-Name': encodeURIComponent(asset.name),
      },
      body: file,
    }),
  ).then((result) => result.message);
}

export async function askAboutData(
  question: string,
  filters: Filters,
): Promise<ChatResponse> {
  return readJson<ChatResponse>(
    await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, ...filters }),
    }),
  );
}
