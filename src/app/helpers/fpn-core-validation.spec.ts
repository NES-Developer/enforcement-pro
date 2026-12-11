import { EnviroPost } from '../models/enviro';
import { NotebookEntry } from '../models/notebook-entry';
import {
  enviroStepperStep,
  findFirstMissingFpnField,
  findFirstMissingNotebookField,
  formatDateOfBirth,
  hasInProgressFpnDraft,
  isValidDateOfBirth,
} from './fpn-core-validation';

function completeDraft(): EnviroPost {
  const enviro = new EnviroPost();
  enviro.site_id = 10;
  enviro.zone_id = 3;
  enviro.offence_type_id = 2;
  enviro.offence_id = 8;
  enviro.is_bwc_active = 'Yes';
  enviro.salutation = 'Mr';
  enviro.first_name = 'Alex';
  enviro.last_name = 'Jones';
  enviro.address = '1 High Street';
  enviro.town = 'Bristol';
  enviro.county = 'United Kingdom';
  enviro.post_code = 'BS1 1AA';
  enviro.date_of_birth = '1990/01/02';
  enviro.proof_of_address = '1';
  enviro.proof_of_id = '2';
  enviro.location_id = 4;
  enviro.action_id = 5;
  enviro.language = 'English';
  enviro.offence_location = 'High Street';
  enviro.offence_postal_code = 'BS1 4DJ';
  enviro.town_area = 'Central';
  enviro.poi = 'Tesco';
  enviro.poi_prefix_id = 2;
  enviro.land_type_id = 1;
  enviro.offence_images = ['data:image/png;base64,abc'];
  enviro.signature = 'data:image/png;base64,sig';
  return enviro;
}

describe('fpn-core-validation', () => {
  it('sends a half-finished offender, including BWC and DOB, to the offender step', () => {
    const enviro = completeDraft();
    enviro.is_bwc_active = '';
    enviro.date_of_birth = '';

    const gap = findFirstMissingFpnField(enviro);

    expect(gap?.wizardStep).toBe('offender');
    expect(gap?.stepperStep).toBe(2);
    expect(enviroStepperStep(enviro)).toBe(2);
  });

  it('gates submit on a missing signature', () => {
    const enviro = completeDraft();
    enviro.signature = '';

    const gap = findFirstMissingFpnField(enviro);

    expect(gap?.field).toBe('signature');
    expect(gap?.wizardStep).toBe('signature');
    expect(gap?.stepperStep).toBe(7);
    expect(gap?.message).toContain('signature');
  });

  it('asks for a photo on the evidence step', () => {
    const enviro = completeDraft();
    enviro.offence_images = [];

    const gap = findFirstMissingFpnField(enviro);

    expect(gap?.field).toBe('offence_images');
    expect(gap?.stepperStep).toBe(6);
  });

  it('returns no gap when the core FPN fields are complete', () => {
    const enviro = completeDraft();

    expect(findFirstMissingFpnField(enviro)).toBeNull();
    expect(enviroStepperStep(enviro)).toBe(8);
  });

  it('rejects placeholder location, town, and point of interest', () => {
    const enviro = completeDraft();
    enviro.offence_location = 'test';

    expect(findFirstMissingFpnField(enviro)?.field).toBe('offence_location');

    enviro.offence_location = 'High Street';
    enviro.town_area = 'n/a';
    expect(findFirstMissingFpnField(enviro)?.field).toBe('town_area');

    enviro.town_area = 'Central';
    enviro.poi = '';
    expect(findFirstMissingFpnField(enviro)?.field).toBe('poi');

    enviro.poi = 'Tesco';
    enviro.poi_prefix_id = 0;
    expect(findFirstMissingFpnField(enviro)?.field).toBe('poi_prefix_id');
  });

  it('requires the offence postal code on the location step', () => {
    const enviro = completeDraft();
    enviro.offence_postal_code = '  ';

    const gap = findFirstMissingFpnField(enviro);

    expect(gap?.field).toBe('offence_postal_code');
    expect(gap?.message).toContain('Offence Postal Code');
    expect(gap?.wizardStep).toBe('place');
    expect(gap?.stepperStep).toBe(5);
  });

  it('sends missing timestamps back to the location step', () => {
    const enviro = completeDraft();
    enviro.offence_datetime = '';

    const gap = findFirstMissingFpnField(enviro);

    expect(gap?.field).toBe('offence_datetime');
    expect(gap?.wizardStep).toBe('place');
    expect(gap?.stepperStep).toBe(5);
  });

  it('skips zone when the site has no zones', () => {
    const enviro = completeDraft();
    enviro.zone_id = 0;

    expect(findFirstMissingFpnField(enviro, { requireZone: false })).toBeNull();
    expect(findFirstMissingFpnField(enviro)?.wizardStep).toBe('zone');
  });

  it('accepts any non-empty postcode', () => {
    const enviro = completeDraft();
    enviro.post_code = 'XYZ';

    expect(findFirstMissingFpnField(enviro)).toBeNull();
  });

  it('rejects an impossible date of birth', () => {
    expect(isValidDateOfBirth('1990/02/31')).toBeFalse();
    expect(isValidDateOfBirth('2099/01/01')).toBeFalse();
    expect(formatDateOfBirth('1990', '1', '2')).toBe('1990/01/02');
    expect(findFirstMissingFpnField({
      ...completeDraft(),
      date_of_birth: '1990/02/31',
    })?.field).toBe('date_of_birth');
  });

  it('treats notebook as optional after issue', () => {
    const enviro = completeDraft();
    enviro.notebook_entries = new NotebookEntry();

    expect(findFirstMissingFpnField(enviro)).toBeNull();
    expect(findFirstMissingNotebookField(enviro)?.field).toBe('is_fpn_advised');
  });

  it('requires numeric height, build, distance, and nearest bin on the notebook', () => {
    const enviro = completeDraft();
    const notebook = new NotebookEntry();
    notebook.is_fpn_advised = 'yes';
    notebook.is_fpn_handed = 'yes';
    notebook.height_in_feet = '5';
    notebook.height_in_inch = '11';
    notebook.build = '2';
    notebook.hair = 3;
    notebook.distance_from_offender = 'close';
    notebook.nearest_bin = '4';
    notebook.gender = 'Male';
    notebook.visibility_id = 1;
    notebook.weather_id = 1;
    notebook.ethnicity_id = 1;
    enviro.notebook_entries = notebook;

    expect(findFirstMissingNotebookField(enviro)?.field).toBe('distance_from_offender');

    notebook.distance_from_offender = '2.5';
    notebook.nearest_bin = 'bin';
    expect(findFirstMissingNotebookField(enviro)?.field).toBe('nearest_bin');

    notebook.nearest_bin = '8';
    expect(findFirstMissingNotebookField(enviro)).toBeNull();
  });

  it('does not require a name, address, or date of birth for a walk off', () => {
    const enviro = completeDraft();
    enviro.subject_type = 'walkoff';
    enviro.salutation = '';
    enviro.first_name = '';
    enviro.last_name = '';
    enviro.address = '';
    enviro.town = '';
    enviro.post_code = '';
    enviro.date_of_birth = '';
    enviro.walk_off.vehicle_state = 'parked';
    enviro.walk_off.registration_plate = 'AB12 CDE';
    enviro.walk_off.car_make_id = 1;
    enviro.walk_off.car_model_id = 2;
    enviro.walk_off.car_colour_id = 3;
    enviro.walk_off.offence_type_description = 'Cigarette end';
    enviro.walk_off.clothing_details = 'Blue jacket';

    expect(findFirstMissingFpnField(enviro)).toBeNull();
  });

  it('sends an incomplete walk off back to the offender step', () => {
    const enviro = completeDraft();
    enviro.subject_type = 'walkoff';
    enviro.walk_off.registration_plate = '';

    expect(findFirstMissingFpnField(enviro)?.field).toBe('vehicle_state');
    expect(findFirstMissingFpnField(enviro)?.wizardStep).toBe('offender');
  });

  it('requires a walk off statement in the notebook', () => {
    const enviro = completeDraft();
    enviro.subject_type = 'walkoff';
    const notebook = new NotebookEntry();
    notebook.is_fpn_advised = 'yes';
    notebook.is_fpn_handed = 'yes';
    notebook.height_in_feet = '5';
    notebook.height_in_inch = '8';
    notebook.build = '2';
    notebook.hair = 3;
    notebook.distance_from_offender = '2';
    notebook.nearest_bin = '4';
    notebook.gender = 'Male';
    notebook.visibility_id = 1;
    notebook.weather_id = 1;
    notebook.ethnicity_id = 1;
    enviro.notebook_entries = notebook;

    expect(findFirstMissingNotebookField(enviro)?.field).toBe('statement_key');

    enviro.walk_off.statement_key = 'driver_drove_away';
    expect(findFirstMissingNotebookField(enviro)).toBeNull();
  });

  it('detects an in-progress draft', () => {
    expect(hasInProgressFpnDraft(completeDraft())).toBeTrue();
    expect(hasInProgressFpnDraft(new EnviroPost())).toBeFalse();
  });
});
