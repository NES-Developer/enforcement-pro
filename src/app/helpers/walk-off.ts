import { EnviroPost } from '../models/enviro';
import { NotebookEntry } from '../models/notebook-entry';
import { WALK_OFF_STATEMENTS, WalkOffDetails } from '../models/walk-off';

export function isWalkOff(enviro: EnviroPost | null | undefined): boolean {
  return String(enviro?.subject_type || '').trim().toLowerCase() === 'walkoff';
}

export function ensureWalkOff(enviro: EnviroPost): WalkOffDetails {
  if (!enviro.walk_off) {
    enviro.walk_off = new WalkOffDetails();
  }
  return enviro.walk_off;
}

export function walkOffStatement(key: string): string {
  return WALK_OFF_STATEMENTS.find(item => item.key === key)?.text || '';
}

export function applyWalkOffStatement(enviro: EnviroPost, notebook: NotebookEntry | null | undefined, key: string): void {
  const walkOff = ensureWalkOff(enviro);
  walkOff.statement_key = key;
  const text = walkOffStatement(key);
  if (!text) {
    return;
  }
  if (notebook) {
    notebook.officer_statement = text;
  }
  if (enviro.notebook_entries) {
    enviro.notebook_entries.officer_statement = text;
  }
}

export const WALK_OFF_PROOF_LABEL = 'walk off';

export function walkOffOptionId(options: Array<{ id?: unknown; textOnMachine?: string; name?: string }> | null | undefined): string {
  const match = (options || []).find((option) => {
    const label = String(option?.textOnMachine || option?.name || '').trim().toLowerCase();
    return label === WALK_OFF_PROOF_LABEL;
  });
  const id = Number(match?.id);
  return Number.isFinite(id) && id > 0 ? String(id) : '';
}

export function applyWalkOffProofs(
  enviro: EnviroPost,
  addressOptions: Array<{ id?: unknown; textOnMachine?: string; name?: string }>,
  idOptions: Array<{ id?: unknown; textOnMachine?: string; name?: string }>
): void {
  if (!isWalkOff(enviro)) {
    return;
  }
  const addressId = walkOffOptionId(addressOptions);
  const idId = walkOffOptionId(idOptions);
  if (addressId) {
    enviro.proof_of_address = addressId;
  }
  if (idId) {
    enviro.proof_of_id = idId;
  }
}

export function clearWalkOffProofs(
  enviro: EnviroPost,
  addressOptions: Array<{ id?: unknown; textOnMachine?: string; name?: string }>,
  idOptions: Array<{ id?: unknown; textOnMachine?: string; name?: string }>
): void {
  const addressId = walkOffOptionId(addressOptions);
  const idId = walkOffOptionId(idOptions);
  if (addressId && String(enviro.proof_of_address) === addressId) {
    enviro.proof_of_address = '';
  }
  if (idId && String(enviro.proof_of_id) === idId) {
    enviro.proof_of_id = '';
  }
}

export function personLabel(enviro: EnviroPost | null | undefined): string {
  const name = `${enviro?.first_name || ''} ${enviro?.last_name || ''}`.trim();
  if (!isWalkOff(enviro)) {
    return name;
  }

  const plate = enviro?.walk_off?.registration_plate || '';
  if (plate && name) {
    return `${plate} · ${name}`;
  }
  if (plate) {
    return `Walk off ${plate}`;
  }
  return name || 'Walk off';
}
