import { ENV } from '@/config/env';

export const CANONICAL_CHED_CATEGORIES = [
  'General Education',
  'Core / Foundation',
  'Professional / Major',
  'Electives / Cognates',
  'Practicum / OJT / Thesis',
  'PE / NSTP / Institutional',
] as const;

export type CanonicalChedCategory = (typeof CANONICAL_CHED_CATEGORIES)[number];

export const CANONICAL_CATEGORY_TO_AMS_ID: Record<string, string> = {
  'General Education': 'cat-gened',
  'Core / Foundation': 'cat-eng',
  'Professional / Major': 'cat-core',
  'Electives / Cognates': 'cat-elec',
  'Practicum / OJT / Thesis': 'cat-core',
  'PE / NSTP / Institutional': 'cat-inst',
};

export interface AiHealthResponse {
  ok: boolean;
  service: string;
  model: string;
  loraLoaded: boolean;
  loraPath: string | null;
  llm: {
    online: boolean;
    endpoint: string;
  };
}

export interface AiValidationReason {
  code: string;
  message: string;
}

export interface AiCmoItem {
  title: string;
  units: number;
  lec?: number;
  lab?: number;
  sectionGroup?: string;
  category: string;
  categoryId?: string;
}

export interface AiCmoCourse {
  title: string;
  sectionGroup: string;
  classification: string;
  category: string;
  categoryId: string;
  lec: number;
  lab: number;
  units: number;
  page?: number;
}

export interface AiCmoTotals {
  courseCount: number;
  lec: number;
  lab: number;
  units: number;
  statedLec: number | null;
  statedLab: number | null;
  statedUnits: number | null;
  unitsMatchGrandTotal: boolean;
}

export interface AiPreviewPage {
  page: number;
  image: string;
}

export interface AiCmoParseResponse {
  ok: boolean;
  status?: 'verified' | 'needs_review';
  mode?: string;
  ocrSource?: string;
  error?: string;
  latencySec?: number;
  source?: {
    programCode?: string;
    filename?: string;
    sourceUrl?: string;
    fetchedFrom?: string;
  };
  ingest?: {
    pageCount?: number;
    isDigital?: boolean;
    coverPage?: number;
    summaryPages?: number[];
    outlinePages?: number[];
  };
  data?: {
    cmoReference?: string;
    effectiveYear?: number | string;
    program?: string;
    title?: string;
    minTotalUnits?: number;
    items?: AiCmoItem[];
    courses?: AiCmoCourse[];
    totals?: AiCmoTotals;
  };
  validation?: {
    needsReview: boolean;
    statedTotal: number | null;
    itemsTotal: number;
    delta: number | null;
    itemCount: number;
    reasons: AiValidationReason[];
  };
  attempts?: Array<{
    attempt: number;
    llmSec: number;
    needsReview: boolean;
    reasonCodes: string[];
  }>;
  preview?: {
    coverPage?: number;
    coverImage?: string | null;
    outlineImages?: AiPreviewPage[];
    summaryImages?: AiPreviewPage[];
  };
}

export interface AiCmoParseRequest {
  pdfBase64?: string;
  coverPage?: number;
  summaryPages?: number[];
  coverText?: string;
  summaryText?: string;
  mode?: 'auto' | 'hybrid' | 'text';
  maxRetries?: number;
  includePreview?: boolean;
}

export async function fetchAiHealth(timeoutMs = 2000): Promise<AiHealthResponse | null> {
  try {
    const res = await fetch(`${ENV.aiBackendUrl}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as AiHealthResponse;
  } catch {
    return null;
  }
}

export interface AiCmoUpdateRequest {
  programCode: string;
  sourceUrl?: string;
  coverPage?: number;
  summaryPages?: number[];
  mode?: 'auto' | 'hybrid' | 'text';
  maxRetries?: number;
  includePreview?: boolean;
}

export async function autoUpdateCmoWithAi(
  payload: AiCmoUpdateRequest,
): Promise<AiCmoParseResponse> {
  const res = await fetch(`${ENV.aiBackendUrl}/v1/cmo/update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'auto',
      maxRetries: 2,
      includePreview: true,
      ...payload,
    }),
  });
  return (await res.json()) as AiCmoParseResponse;
}

export async function parseCmoWithAi(payload: AiCmoParseRequest): Promise<AiCmoParseResponse> {
  const res = await fetch(`${ENV.aiBackendUrl}/v1/cmo/parse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'auto',
      maxRetries: 2,
      includePreview: true,
      ...payload,
    }),
  });
  return (await res.json()) as AiCmoParseResponse;
}

export async function chatWithAi(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): Promise<string | null> {
  const res = await fetch(`${ENV.aiBackendUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ENV.aiModel,
      temperature: 0.2,
      max_tokens: 1024,
      messages,
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data?.choices?.[0]?.message?.content?.trim() || null;
}
