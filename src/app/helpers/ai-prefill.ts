import { EnviroPost } from '../models/enviro';
import { NotebookEntry } from '../models/notebook-entry';
import { ensureNotebookEntries } from './fpn-core-validation';

export type PhotoLabel = '' | 'offender' | 'evidence' | 'other';

export interface ImageMeta {
  key: string;
  label: PhotoLabel;
}

export interface AiSuggestion {
  field: string;
  value: string | number;
}

export interface AiPrefillRecord {
  caseKey: string;
  imageKey: string;
  label: 'offender' | 'evidence' | 'other';
  status: 'pending' | 'ready' | 'failed' | 'skipped';
  localId: string;
  enviroId: number;
  fpnNumber: string;
  offenceName: string;
  reviewTitle: string;
  reviewDescription: string;
  suggestions: AiSuggestion[];
  updatedAt: string;
}

export interface AiCaseLink {
  caseKey?: string;
  localId?: string;
  enviroId?: number;
  fpnNumber?: string;
}

const NOTEBOOK_FIELDS: Record<string, keyof NotebookEntry> = {
  ethnicity: 'ethnicity_id',
  gender: 'gender',
  build: 'build',
  hair: 'hair',
  weather_id: 'weather_id',
  visibility_id: 'visibility_id',
};

const ENVIRO_FIELDS: Record<string, keyof EnviroPost> = {
  land_type_id: 'land_type_id',
  poi_prefix_id: 'poi_prefix_id',
  description: 'description',
};

export function matchesAiCase(record: AiPrefillRecord, link: AiCaseLink): boolean {
  if (link.caseKey && record.caseKey === link.caseKey) {
    return true;
  }
  if (link.localId && record.localId && record.localId === link.localId) {
    return true;
  }
  if (Number(link.enviroId) > 0 && record.enviroId === Number(link.enviroId)) {
    return true;
  }
  if (link.fpnNumber && record.fpnNumber && record.fpnNumber === link.fpnNumber) {
    return true;
  }
  return false;
}

export function upsertAiPrefill(records: AiPrefillRecord[], next: AiPrefillRecord): AiPrefillRecord[] {
  const rest = records.filter((item) => !(item.caseKey === next.caseKey && item.imageKey === next.imageKey));
  return [...rest, next].slice(-80);
}

export function linkAiPrefill(records: AiPrefillRecord[], link: AiCaseLink): AiPrefillRecord[] {
  if (!link.caseKey) {
    return records;
  }

  return records.map((item) => {
    if (item.caseKey !== link.caseKey) {
      return item;
    }
    return {
      ...item,
      localId: link.localId || item.localId,
      enviroId: Number(link.enviroId) > 0 ? Number(link.enviroId) : item.enviroId,
      fpnNumber: link.fpnNumber || item.fpnNumber,
    };
  });
}

export function forgetAiPrefill(records: AiPrefillRecord[], link: AiCaseLink): AiPrefillRecord[] {
  return records.filter((item) => !matchesAiCase(item, link));
}

export function applyAiToEnviro(enviro: EnviroPost, records: AiPrefillRecord[]): boolean {
  const notebook = ensureNotebookEntries(enviro);
  let changed = applyAiToNotebook(notebook, records);

  const ready = readyRecords(records);
  for (const record of ready) {
    for (const suggestion of record.suggestions) {
      const field = ENVIRO_FIELDS[suggestion.field];
      if (!field || !isEmpty((enviro as any)[field])) {
        continue;
      }
      (enviro as any)[field] = coerce(field, suggestion.value);
      changed = true;
    }
    if (isEmpty(enviro.description) && record.reviewDescription) {
      enviro.description = clip(record.reviewDescription, 190);
      changed = true;
    }
  }

  return changed;
}

export function applyAiToNotebook(notebook: NotebookEntry, records: AiPrefillRecord[]): boolean {
  let changed = false;
  for (const record of readyRecords(records)) {
    if (isEmpty(notebook.officer_statement) && record.reviewDescription) {
      notebook.officer_statement = record.reviewDescription;
      changed = true;
    }
    if (record.label === 'offender' && isEmpty(notebook.distinguishing_features) && record.reviewDescription) {
      notebook.distinguishing_features = clip(record.reviewDescription, 250);
      changed = true;
    }
    for (const suggestion of record.suggestions) {
      const field = NOTEBOOK_FIELDS[suggestion.field];
      if (!field || !isEmpty((notebook as any)[field])) {
        continue;
      }
      (notebook as any)[field] = coerce(field, suggestion.value);
      changed = true;
    }
  }
  return changed;
}

export function suggestionsFromReview(payload: any): AiSuggestion[] {
  const rows = Array.isArray(payload?.suggestions) ? payload.suggestions : [];
  return rows
    .map((row: any) => ({
      field: String(row?.field || ''),
      value: row?.value,
    }))
    .filter((row: AiSuggestion) => row.field && !isEmpty(row.value));
}

function readyRecords(records: AiPrefillRecord[]): AiPrefillRecord[] {
  return [...records]
    .filter((item) => item.status === 'ready')
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
}

function coerce(field: string, value: string | number): string | number {
  if (field === 'gender' || field === 'description') {
    return String(value);
  }
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : String(value);
}

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value === 'number') {
    return value <= 0;
  }
  const text = String(value).trim();
  return text === '' || text === '0';
}

function clip(value: string, limit: number): string {
  const text = value.trim();
  return text.length <= limit ? text : text.slice(0, limit);
}
