import { Injectable, NgZone } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { compressDataUrl } from '../helpers/image-compress';
import {
  AiCaseLink,
  AiPrefillRecord,
  applyAiToEnviro,
  applyAiToNotebook,
  forgetAiPrefill,
  linkAiPrefill,
  matchesAiCase,
  suggestionsFromReview,
  upsertAiPrefill,
} from '../helpers/ai-prefill';
import { EnviroPost } from '../models/enviro';
import { NotebookEntry } from '../models/notebook-entry';
import { ApiService } from './enforcementpro/api.service';
import { DataService } from './enforcementpro/data.service';

const STORAGE_KEY = 'ai_prefill';

/** Photo review is paused in the app. The review method and API call stay in place. */
const AI_REVIEW_PAUSED = true;

@Injectable({
  providedIn: 'root',
})
export class AiPrefillService {
  readonly changes$ = new Subject<void>();

  private records: AiPrefillRecord[] = [];
  private generation = new Map<string, number>();

  constructor(
    private api: ApiService,
    private data: DataService,
    private zone: NgZone,
  ) {
    this.records = this.read();
  }

  status(caseKey: string, imageKey: string): string {
    const record = this.records.find((item) => item.caseKey === caseKey && item.imageKey === imageKey);
    if (!record || record.label === 'other') {
      return '';
    }
    if (record.status === 'pending') {
      return 'Reading photo…';
    }
    if (record.status === 'ready') {
      return 'Suggestions ready';
    }
    if (record.status === 'failed') {
      return 'Could not read photo';
    }
    return '';
  }

  reviewPhoto(enviro: EnviroPost, imageKey: string, label: 'offender' | 'evidence', image: string, offence = ''): void {
    if (AI_REVIEW_PAUSED) {
      return;
    }
    const caseKey = this.ensureCaseKey(enviro);
    const generation = (this.generation.get(imageKey) || 0) + 1;
    this.generation.set(imageKey, generation);
    this.put({
      caseKey,
      imageKey,
      label,
      status: 'pending',
      localId: enviro.local_id || '',
      enviroId: Number(enviro.enviro_id) || 0,
      fpnNumber: enviro.fpn_number || '',
      offenceName: offence,
      reviewTitle: '',
      reviewDescription: '',
      suggestions: [],
      updatedAt: new Date().toISOString(),
    });

    void this.send(caseKey, imageKey, label, image, offence, generation);
  }

  skipPhoto(enviro: EnviroPost, imageKey: string): void {
    const caseKey = this.ensureCaseKey(enviro);
    this.generation.set(imageKey, (this.generation.get(imageKey) || 0) + 1);
    this.put({
      caseKey,
      imageKey,
      label: 'other',
      status: 'skipped',
      localId: enviro.local_id || '',
      enviroId: Number(enviro.enviro_id) || 0,
      fpnNumber: enviro.fpn_number || '',
      offenceName: '',
      reviewTitle: '',
      reviewDescription: '',
      suggestions: [],
      updatedAt: new Date().toISOString(),
    });
  }

  dropPhoto(caseKey: string, imageKey: string): void {
    this.generation.set(imageKey, (this.generation.get(imageKey) || 0) + 1);
    this.records = this.records.filter((item) => !(item.caseKey === caseKey && item.imageKey === imageKey));
    this.write();
  }

  reviewLabeledPhotos(enviro: EnviroPost, offence = ''): void {
    if (AI_REVIEW_PAUSED) {
      return;
    }
    const images = enviro.offence_images || [];
    (enviro.image_meta || []).forEach((meta, index) => {
      if ((meta.label !== 'offender' && meta.label !== 'evidence') || !images[index]) {
        return;
      }
      const existing = this.records.find((item) => item.caseKey === enviro.case_key && item.imageKey === meta.key);
      if (existing && existing.offenceName === offence && (existing.status === 'ready' || existing.status === 'pending')) {
        return;
      }
      this.reviewPhoto(enviro, meta.key, meta.label, images[index], offence);
    });
  }

  linkIssued(caseKey: string, link: AiCaseLink): void {
    if (!caseKey) {
      return;
    }
    this.records = linkAiPrefill(this.records, { ...link, caseKey });
    this.write();
    this.applyCase(caseKey);
  }

  forget(link: AiCaseLink): void {
    this.records = forgetAiPrefill(this.records, link);
    this.write();
  }

  applyToEnviro(enviro: EnviroPost | null | undefined): boolean {
    if (AI_REVIEW_PAUSED || !enviro?.case_key) {
      return false;
    }
    const changed = applyAiToEnviro(enviro, this.recordsFor({ caseKey: enviro.case_key }));
    if (changed) {
      this.data.setEnviroPost(enviro);
    }
    return changed;
  }

  applyToNotebook(notebook: NotebookEntry, link: AiCaseLink): boolean {
    if (AI_REVIEW_PAUSED) {
      return false;
    }
    return applyAiToNotebook(notebook, this.recordsFor(link));
  }

  private async send(
    caseKey: string,
    imageKey: string,
    label: 'offender' | 'evidence',
    image: string,
    offence: string,
    generation: number,
  ): Promise<void> {
    try {
      const compressed = await compressDataUrl(image, 180000);
      const response = await firstValueFrom(this.api.reviewPhoto({
        case_key: caseKey,
        image_key: imageKey,
        label,
        image: compressed,
        offence,
      }));
      this.zone.run(() => this.receive(caseKey, imageKey, label, offence, generation, response));
    } catch (error: any) {
      this.zone.run(() => this.fail(caseKey, imageKey, generation, error?.message || 'Could not read photo'));
    }
  }

  private receive(caseKey: string, imageKey: string, label: 'offender' | 'evidence', offence: string, generation: number, response: any): void {
    if (this.generation.get(imageKey) !== generation) {
      return;
    }
    if (response?.case_key && response.case_key !== caseKey) {
      return;
    }
    if (response?.image_key && response.image_key !== imageKey) {
      return;
    }
    if (response?.ok === false) {
      this.fail(caseKey, imageKey, generation, response?.message || 'Could not read photo');
      return;
    }

    const current = this.records.find((item) => item.caseKey === caseKey && item.imageKey === imageKey);
    if (!current) {
      return;
    }
    this.put({
      caseKey,
      imageKey,
      label,
      status: 'ready',
      localId: current?.localId || '',
      enviroId: current?.enviroId || 0,
      fpnNumber: current?.fpnNumber || '',
      offenceName: offence,
      reviewTitle: String(response?.review_title || ''),
      reviewDescription: String(response?.review_description || ''),
      suggestions: suggestionsFromReview(response),
      updatedAt: new Date().toISOString(),
    });
    this.applyCase(caseKey);
  }

  private fail(caseKey: string, imageKey: string, generation: number, _message: string): void {
    if (this.generation.get(imageKey) !== generation) {
      return;
    }
    const current = this.records.find((item) => item.caseKey === caseKey && item.imageKey === imageKey);
    if (!current) {
      return;
    }
    this.put({ ...current, status: 'failed', updatedAt: new Date().toISOString() });
  }

  private applyCase(caseKey: string): void {
    const records = this.recordsFor({ caseKey });
    const current = this.data.getEnviroPost();
    if (current?.case_key === caseKey && applyAiToEnviro(current, records)) {
      this.data.setEnviroPost(current);
    }

    const queue = this.data.getEnviroQue();
    const index = queue.findIndex((item) => item.case_key === caseKey || records.some((record) => matchesAiCase(record, {
      localId: item.local_id,
      enviroId: item.enviro_id,
      fpnNumber: item.fpn_number,
    })));
    if (index < 0) {
      return;
    }
    if (applyAiToEnviro(queue[index], records)) {
      this.data.setEnviroQue(queue);
    }
  }

  private recordsFor(link: AiCaseLink): AiPrefillRecord[] {
    return this.records.filter((item) => matchesAiCase(item, link));
  }

  private ensureCaseKey(enviro: EnviroPost): string {
    if (!enviro.case_key) {
      enviro.case_key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      this.data.setEnviroPost(enviro);
    }
    return enviro.case_key;
  }

  private put(record: AiPrefillRecord): void {
    this.records = upsertAiPrefill(this.records, record);
    this.write();
    this.changes$.next();
  }

  private read(): AiPrefillRecord[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private write(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // Suggestions are optional. A full device should not block the FPN.
    }
  }
}
