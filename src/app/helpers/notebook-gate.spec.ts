import { EnviroPost } from '../models/enviro';
import {
  canIssueFpn,
  canOfferOffender2,
  canStartFreshFpn,
  canStartOffender2FromOutstanding,
  draftFromPlace,
  emptyNotebookGate,
  freshFpnBlockMessage,
  mergeServerNotebooks,
  placeFromEnviro,
  recordIssuedFpn,
  satisfyNotebook,
} from './notebook-gate';

function place() {
  return placeFromEnviro(Object.assign(new EnviroPost(), {
    site_id: 4,
    zone_id: 9,
    location_id: 3,
    offence_location: 'High Street',
    offence_postal_code: 'BS1 4DJ',
    town_area: 'Central',
    poi: 'Tesco',
    poi_prefix_id: 2,
    land_type_id: 1,
    lat: '51.4',
    lng: '-2.5',
    first_name: 'Alex',
    last_name: 'Jones',
  }));
}

function ticket(localId: string, allowsOffender2: boolean) {
  return {
    enviroId: 0,
    fpnNumber: '',
    localId,
    allowsOffender2,
    place: place(),
  };
}

describe('notebook-gate', () => {
  it('lets the officer print one FPN and then blocks the next until the notebook is done', () => {
    let gate = emptyNotebookGate();

    expect(canStartFreshFpn(gate)).toBeTrue();
    expect(canOfferOffender2(gate, false)).toBeTrue();

    gate = recordIssuedFpn(gate, ticket('a', true), false);

    expect(canStartFreshFpn(gate)).toBeFalse();
    expect(canIssueFpn(gate, { isOffender2Draft: false, alreadyIssued: false })).toBeFalse();
    expect(canStartOffender2FromOutstanding(gate)).toBeTrue();
    expect(freshFpnBlockMessage(gate)).toContain('Offender 2');

    gate = satisfyNotebook(gate, { localId: 'a' });

    expect(canStartFreshFpn(gate)).toBeTrue();
    expect(freshFpnBlockMessage(gate)).toBeNull();
  });

  it('allows one second offender, copies the place, and blocks a third FPN', () => {
    let gate = recordIssuedFpn(emptyNotebookGate(), ticket('a', true), false);

    expect(canIssueFpn(gate, { isOffender2Draft: true, alreadyIssued: false })).toBeTrue();

    gate = recordIssuedFpn(gate, ticket('b', true), true);

    expect(gate.outstanding).toHaveSize(2);
    expect(gate.outstanding.every((item) => !item.allowsOffender2)).toBeTrue();
    expect(canStartOffender2FromOutstanding(gate)).toBeFalse();
    expect(canOfferOffender2(gate, false)).toBeFalse();
    expect(canIssueFpn(gate, { isOffender2Draft: false, alreadyIssued: false })).toBeFalse();
    expect(canIssueFpn(gate, { isOffender2Draft: true, alreadyIssued: false })).toBeFalse();
    expect(freshFpnBlockMessage(gate)).toBe('Complete the outstanding notebook entry before issuing another FPN.');

    gate = satisfyNotebook(gate, { localId: 'b' });

    expect(canStartFreshFpn(gate)).toBeFalse();
    expect(canStartOffender2FromOutstanding(gate)).toBeFalse();

    gate = satisfyNotebook(gate, { localId: 'a' });

    expect(canStartFreshFpn(gate)).toBeTrue();
  });

  it('copies zone and offence location onto the second offender without the first person', () => {
    const draft = draftFromPlace(place());

    expect(draft.zone_id).toBe(9);
    expect(draft.location_id).toBe(3);
    expect(draft.offence_location).toBe('High Street');
    expect(draft.offence_postal_code).toBe('BS1 4DJ');
    expect(draft.town_area).toBe('Central');
    expect(draft.poi).toBe('Tesco');
    expect(draft.land_type_id).toBe(1);
    expect(draft.lat).toBe('51.4');
    expect(draft.first_name).toBe('');
    expect(draft.last_name).toBe('');
    expect(draft.offence_id).toBe(0);
    expect(draft.signature).toBe('');
  });

  it('clears an outstanding notebook once the server has it and does not open it again', () => {
    let gate = recordIssuedFpn(emptyNotebookGate(), {
      ...ticket('a', true),
      enviroId: 15,
      fpnNumber: 'EP15',
    }, false);

    gate = mergeServerNotebooks(gate, [{
      id: 15,
      fpnNumber: 'EP15',
      hasNotebook: true,
      place: place(),
    }]);

    expect(gate.outstanding).toHaveSize(0);

    gate = mergeServerNotebooks(gate, [{
      id: 15,
      fpnNumber: 'EP15',
      hasNotebook: false,
      place: place(),
    }]);

    expect(gate.outstanding).toHaveSize(0);
  });

  it('still allows offender 2 for a single server FPN that has no notebook', () => {
    const gate = mergeServerNotebooks(emptyNotebookGate(), [{
      id: 20,
      fpnNumber: 'EP20',
      hasNotebook: false,
      place: place(),
    }]);

    expect(canStartFreshFpn(gate)).toBeFalse();
    expect(canStartOffender2FromOutstanding(gate)).toBeTrue();
    expect(gate.outstanding[0].place.offenceLocation).toBe('High Street');
    expect(gate.outstanding[0].place.zoneId).toBe(9);
  });
});
