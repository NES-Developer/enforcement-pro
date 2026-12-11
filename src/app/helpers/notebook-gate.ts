import { EnviroPost } from '../models/enviro';
import { hasInProgressFpnDraft } from './fpn-core-validation';

export interface OffenderPlace {
  siteId: number;
  zoneId: number;
  locationId: number;
  offenceLocation: string;
  offencePostalCode: string;
  townArea: string;
  poi: string;
  poiPrefixId: number;
  landTypeId: number;
  lat: string;
  lng: string;
}

export interface OutstandingNotebook {
  enviroId: number;
  fpnNumber: string;
  localId: string;
  allowsOffender2: boolean;
  place: OffenderPlace;
}

export interface NotebookGate {
  outstanding: OutstandingNotebook[];
  satisfied: string[];
}

export interface IssuedIdentity {
  enviroId: number;
  fpnNumber: string;
  localId: string;
}

export interface ServerFpnNotebook {
  id: number;
  fpnNumber: string;
  hasNotebook: boolean;
  place: OffenderPlace;
}

export interface IssuePermission {
  isOffender2Draft: boolean;
  alreadyIssued: boolean;
}

const SATISFIED_LIMIT = 80;

export function emptyNotebookGate(): NotebookGate {
  return { outstanding: [], satisfied: [] };
}

export function emptyOffenderPlace(): OffenderPlace {
  return {
    siteId: 0,
    zoneId: 0,
    locationId: 0,
    offenceLocation: '',
    offencePostalCode: '',
    townArea: '',
    poi: '',
    poiPrefixId: 0,
    landTypeId: 0,
    lat: '0',
    lng: '0',
  };
}

export function canStartFreshFpn(gate: NotebookGate | null | undefined): boolean {
  return (gate?.outstanding.length ?? 0) === 0;
}

export function canStartOffender2FromOutstanding(gate: NotebookGate | null | undefined): boolean {
  return gate?.outstanding.length === 1 && !!gate.outstanding[0].allowsOffender2;
}

export function canOfferOffender2(gate: NotebookGate | null | undefined, isOffender2Draft: boolean): boolean {
  return !isOffender2Draft && canStartFreshFpn(gate);
}

export function canIssueFpn(gate: NotebookGate | null | undefined, permission: IssuePermission): boolean {
  const outstanding = gate?.outstanding ?? [];
  if (permission.alreadyIssued) {
    return true;
  }

  if (permission.isOffender2Draft) {
    if (outstanding.length >= 2) {
      return false;
    }
    if (outstanding.length === 0) {
      return true;
    }
    return !!outstanding[0].allowsOffender2;
  }

  return outstanding.length === 0;
}

export function freshFpnBlockMessage(gate: NotebookGate | null | undefined): string | null {
  if (canStartFreshFpn(gate)) {
    return null;
  }

  if (canStartOffender2FromOutstanding(gate)) {
    return 'Complete the notebook entry before the next FPN. Use Offender 2 for a second person at the same incident.';
  }

  return 'Complete the outstanding notebook entry before issuing another FPN.';
}

export function offender2DraftIsActive(flag: boolean, enviro: EnviroPost | null | undefined): boolean {
  if (!flag || !enviro) {
    return false;
  }

  return hasInProgressFpnDraft(enviro) || Number(enviro.zone_id) > 0 || !!String(enviro.offence_location || '').trim();
}

export function placeFromEnviro(enviro: EnviroPost | null | undefined): OffenderPlace {
  return {
    siteId: Number(enviro?.site_id) || 0,
    zoneId: Number(enviro?.zone_id) || 0,
    locationId: Number(enviro?.location_id) || 0,
    offenceLocation: String(enviro?.offence_location || ''),
    offencePostalCode: String(enviro?.offence_postal_code || ''),
    townArea: String(enviro?.town_area || ''),
    poi: String(enviro?.poi || ''),
    poiPrefixId: Number(enviro?.poi_prefix_id) || 0,
    landTypeId: Number(enviro?.land_type_id) || 0,
    lat: String(enviro?.lat || '0'),
    lng: String(enviro?.lng || '0'),
  };
}

export function placeFromServerFpn(fpn: any): OffenderPlace {
  return {
    siteId: Number(fpn?.site_id || fpn?.site?.id) || 0,
    zoneId: Number(fpn?.zone_id || fpn?.zone?.id) || 0,
    locationId: Number(fpn?.location_id) || 0,
    offenceLocation: String(fpn?.offence_location || ''),
    offencePostalCode: String(fpn?.offence_postal_code || ''),
    townArea: String(fpn?.town_area || ''),
    poi: String(fpn?.poi || ''),
    poiPrefixId: Number(fpn?.poi_prefix_id) || 0,
    landTypeId: Number(fpn?.land_type_id) || 0,
    lat: String(fpn?.lat ?? '0'),
    lng: String(fpn?.lng ?? '0'),
  };
}

export function preferPlace(primary: OffenderPlace | null | undefined, fallback: OffenderPlace | null | undefined): OffenderPlace {
  const first = primary || emptyOffenderPlace();
  const second = fallback || emptyOffenderPlace();

  return {
    siteId: positive(first.siteId) || positive(second.siteId),
    zoneId: positive(first.zoneId) || positive(second.zoneId),
    locationId: positive(first.locationId) || positive(second.locationId),
    offenceLocation: text(first.offenceLocation) || text(second.offenceLocation),
    offencePostalCode: text(first.offencePostalCode) || text(second.offencePostalCode),
    townArea: text(first.townArea) || text(second.townArea),
    poi: text(first.poi) || text(second.poi),
    poiPrefixId: positive(first.poiPrefixId) || positive(second.poiPrefixId),
    landTypeId: positive(first.landTypeId) || positive(second.landTypeId),
    lat: coordinate(first.lat) || coordinate(second.lat) || '0',
    lng: coordinate(first.lng) || coordinate(second.lng) || '0',
  };
}

export function draftFromPlace(place: OffenderPlace | null | undefined): EnviroPost {
  const draft = new EnviroPost();
  const source = place || emptyOffenderPlace();
  draft.site_id = positive(source.siteId);
  draft.zone_id = positive(source.zoneId);
  draft.location_id = positive(source.locationId);
  draft.offence_location = text(source.offenceLocation);
  draft.offence_postal_code = text(source.offencePostalCode);
  draft.town_area = text(source.townArea);
  draft.poi = text(source.poi);
  draft.poi_prefix_id = positive(source.poiPrefixId);
  draft.land_type_id = positive(source.landTypeId);
  draft.lat = coordinate(source.lat) || '0';
  draft.lng = coordinate(source.lng) || '0';
  return draft;
}

export function issuedIdentity(source: Partial<EnviroPost> | null | undefined, response?: any): IssuedIdentity {
  const payload = response?.data && typeof response.data === 'object' ? response.data : (response || {});
  return {
    enviroId: positive(payload.id || payload.enviro_id || source?.enviro_id),
    fpnNumber: text(payload.fpn_number || source?.fpn_number),
    localId: text(source?.local_id),
  };
}

export function sameIssuedTicket(left: Partial<IssuedIdentity> | null | undefined, right: Partial<IssuedIdentity> | null | undefined): boolean {
  const keys = identityKeys(left);
  if (!keys.length) {
    return false;
  }

  const other = new Set(identityKeys(right));
  return keys.some((key) => other.has(key));
}

export function recordIssuedFpn(gate: NotebookGate | null | undefined, entry: OutstandingNotebook, isOffender2: boolean): NotebookGate {
  const next = cloneGate(gate);
  if (isSatisfied(next, entry)) {
    return satisfyNotebook(next, entry);
  }

  let outstanding = next.outstanding.filter((item) => !sameIssuedTicket(item, entry));
  if (isOffender2) {
    outstanding = outstanding.map((item) => ({ ...item, allowsOffender2: false }));
  }

  outstanding.push({
    ...entry,
    place: { ...(entry.place || emptyOffenderPlace()) },
    allowsOffender2: isOffender2 ? false : !!entry.allowsOffender2,
  });

  return { ...next, outstanding };
}

export function satisfyNotebook(gate: NotebookGate | null | undefined, match: Partial<IssuedIdentity>): NotebookGate {
  const next = cloneGate(gate);
  const keys = identityKeys(match);
  return {
    outstanding: next.outstanding.filter((item) => !sameIssuedTicket(item, match)),
    satisfied: keys.length ? trimSatisfied([...next.satisfied, ...keys]) : next.satisfied,
  };
}

export function mergeServerNotebooks(gate: NotebookGate | null | undefined, server: ServerFpnNotebook[]): NotebookGate {
  let next = cloneGate(gate);

  for (const item of server || []) {
    if (!item?.hasNotebook) {
      continue;
    }
    next = satisfyNotebook(next, { enviroId: item.id, fpnNumber: item.fpnNumber, localId: '' });
  }

  for (const item of server || []) {
    if (!item || item.hasNotebook) {
      continue;
    }

    const match = { enviroId: positive(item.id), fpnNumber: text(item.fpnNumber), localId: '' };
    if (!identityKeys(match).length || isSatisfied(next, match)) {
      continue;
    }

    const existing = next.outstanding.find((entry) => sameIssuedTicket(entry, match));
    if (existing) {
      existing.enviroId = existing.enviroId || match.enviroId;
      existing.fpnNumber = existing.fpnNumber || match.fpnNumber;
      existing.place = preferPlace(existing.place, item.place);
      continue;
    }

    next.outstanding.push({
      enviroId: match.enviroId,
      fpnNumber: match.fpnNumber,
      localId: '',
      allowsOffender2: next.outstanding.length === 0,
      place: item.place || emptyOffenderPlace(),
    });
  }

  return next;
}

export function normaliseNotebookGate(value: unknown): NotebookGate {
  const raw = value && typeof value === 'object' ? value as Partial<NotebookGate> : {};
  const outstanding = Array.isArray(raw.outstanding) ? raw.outstanding : [];

  return {
    outstanding: outstanding.map((item) => ({
      enviroId: positive(item?.enviroId),
      fpnNumber: text(item?.fpnNumber),
      localId: text(item?.localId),
      allowsOffender2: !!item?.allowsOffender2,
      place: {
        ...emptyOffenderPlace(),
        ...(item?.place || {}),
      },
    })).filter((item) => identityKeys(item).length > 0),
    satisfied: trimSatisfied(Array.isArray(raw.satisfied) ? raw.satisfied.map((item) => text(item)) : []),
  };
}

export function serverNotebookFromFpn(fpn: any): ServerFpnNotebook {
  const notebook = fpn?.notebook_entry;
  const hasNotebook = Array.isArray(notebook) ? notebook.length > 0 : !!notebook && notebook.length !== 0;
  return {
    id: positive(fpn?.id),
    fpnNumber: text(fpn?.fpn_number),
    hasNotebook,
    place: placeFromServerFpn(fpn),
  };
}

function cloneGate(gate: NotebookGate | null | undefined): NotebookGate {
  const normalised = normaliseNotebookGate(gate || emptyNotebookGate());
  return {
    outstanding: normalised.outstanding.map((item) => ({ ...item, place: { ...item.place } })),
    satisfied: [...normalised.satisfied],
  };
}

function isSatisfied(gate: NotebookGate, match: Partial<IssuedIdentity>): boolean {
  const keys = identityKeys(match);
  return keys.some((key) => gate.satisfied.includes(key));
}

function identityKeys(match: Partial<IssuedIdentity> | null | undefined): string[] {
  const keys: string[] = [];
  const enviroId = positive(match?.enviroId);
  const fpnNumber = text(match?.fpnNumber);
  const localId = text(match?.localId);

  if (enviroId) {
    keys.push(`enviro:${enviroId}`);
  }
  if (fpnNumber) {
    keys.push(`fpn:${fpnNumber}`);
  }
  if (localId) {
    keys.push(`local:${localId}`);
  }
  return keys;
}

function trimSatisfied(keys: string[]): string[] {
  const unique = Array.from(new Set(keys.filter((key) => key.startsWith('enviro:') || key.startsWith('fpn:') || key.startsWith('local:'))));
  return unique.slice(-SATISFIED_LIMIT);
}

function positive(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function coordinate(value: unknown): string {
  const raw = text(value);
  if (!raw || raw === '0') {
    return '';
  }
  return raw;
}
