import { EnviroPost } from '../models/enviro';
import { NotebookEntry } from '../models/notebook-entry';
import {
  AiPrefillRecord,
  applyAiToEnviro,
  applyAiToNotebook,
  forgetAiPrefill,
  linkAiPrefill,
  matchesAiCase,
} from './ai-prefill';

function record(patch: Partial<AiPrefillRecord> = {}): AiPrefillRecord {
  return {
    caseKey: 'case-a',
    imageKey: 'img-1',
    label: 'evidence',
    status: 'ready',
    localId: '',
    enviroId: 0,
    fpnNumber: '',
    offenceName: 'Litter',
    reviewTitle: 'Cigarette',
    reviewDescription: 'A cigarette end on the pavement.',
    suggestions: [
      { field: 'weather_id', value: 4 },
      { field: 'description', value: 'Cigarette end on the pavement.' },
    ],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  };
}

describe('ai-prefill index', () => {
  it('maps a late result by case, local id, enviro id, or FPN number', () => {
    const stored = linkAiPrefill([record()], {
      caseKey: 'case-a',
      localId: 'local-1',
      enviroId: 15,
      fpnNumber: 'EP15',
    })[0];

    expect(matchesAiCase(stored, { caseKey: 'case-a' })).toBeTrue();
    expect(matchesAiCase(stored, { localId: 'local-1' })).toBeTrue();
    expect(matchesAiCase(stored, { enviroId: 15 })).toBeTrue();
    expect(matchesAiCase(stored, { fpnNumber: 'EP15' })).toBeTrue();
    expect(matchesAiCase(stored, { caseKey: 'case-b' })).toBeFalse();
  });

  it('keeps the second FPN separate and drops a case when its notebook is submitted', () => {
    const records = [
      record({ caseKey: 'case-a', enviroId: 15 }),
      record({ caseKey: 'case-b', imageKey: 'img-2', enviroId: 0 }),
    ];

    const remaining = forgetAiPrefill(records, { enviroId: 15 });

    expect(remaining.map((item) => item.caseKey)).toEqual(['case-b']);
  });

  it('fills empty enviro and notebook fields without replacing what the officer typed', () => {
    const enviro = new EnviroPost();
    enviro.description = 'Officer note';
    enviro.notebook_entries = new NotebookEntry();

    applyAiToEnviro(enviro, [record({
      label: 'offender',
      suggestions: [
        { field: 'gender', value: 'Male' },
        { field: 'hair', value: 2 },
        { field: 'description', value: 'Should not replace' },
      ],
    })]);

    expect(enviro.description).toBe('Officer note');
    expect(enviro.notebook_entries.gender).toBe('Male');
    expect(enviro.notebook_entries.hair).toBe(2);
    expect(enviro.notebook_entries.officer_statement).toBe('A cigarette end on the pavement.');
    expect(enviro.notebook_entries.distinguishing_features).toBe('A cigarette end on the pavement.');
  });

  it('applies notebook suggestions onto a posted notebook form', () => {
    const notebook = new NotebookEntry();
    notebook.gender = 'Female';

    applyAiToNotebook(notebook, [record({
      suggestions: [
        { field: 'gender', value: 'Male' },
        { field: 'ethnicity', value: 3 },
      ],
    })]);

    expect(notebook.gender).toBe('Female');
    expect(notebook.ethnicity_id).toBe(3);
  });
});
