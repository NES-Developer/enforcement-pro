import { WalkOffDetails } from '../models/walk-off';
import { applyVehicleLookup, VehicleLookupResult } from './vehicle-lookup';

const catalogue = {
  makes: [
    { id: 4, name: 'Ford' },
    { id: 8, name: 'BMW' },
  ],
  models: [
    { id: 11, name: 'Focus', car_make_id: 4 },
    { id: 21, name: '3 Series', car_make_id: 8 },
  ],
  colours: [
    { id: 2, name: 'Blue', code: 'BLUE' },
  ],
};

function result(overrides: Partial<VehicleLookupResult> = {}): VehicleLookupResult {
  return {
    registration: 'AB12 CDE',
    make: 'FORD',
    colour: 'BLUE',
    fuel_type: 'PETROL',
    year_of_manufacture: 2019,
    tax_status: 'Taxed',
    mot_status: 'Valid',
    engine_capacity: 998,
    month_of_first_registration: '2019-03',
    car_make_id: 4,
    car_make_name: 'Ford',
    car_colour_id: 2,
    car_colour_name: 'Blue',
    car_model_id: null,
    car_model_name: null,
    ...overrides,
  };
}

describe('applyVehicleLookup', () => {
  it('fills the make and colour and clears a model from another make', () => {
    const walkOff = new WalkOffDetails();
    walkOff.car_make_id = 8;
    walkOff.car_model_id = 21;
    walkOff.car_colour_id = 0;

    const message = applyVehicleLookup(walkOff, result(), catalogue);

    expect(walkOff.car_make_id).toBe(4);
    expect(walkOff.car_colour_id).toBe(2);
    expect(walkOff.car_model_id).toBe(0);
    expect(message).toContain('Filled in Ford and Blue.');
    expect(message).toContain('Choose the model');
    expect(message).toContain('Petrol, 2019.');
  });

  it('keeps the model when the make does not change', () => {
    const walkOff = new WalkOffDetails();
    walkOff.car_make_id = 4;
    walkOff.car_model_id = 11;
    walkOff.car_colour_id = 2;

    const message = applyVehicleLookup(walkOff, result(), catalogue);

    expect(walkOff.car_model_id).toBe(11);
    expect(message).toContain('Ford and Blue already match');
    expect(message).not.toContain('Choose the model');
  });

  it('leaves an unknown make for the officer to choose', () => {
    const walkOff = new WalkOffDetails();

    const message = applyVehicleLookup(walkOff, result({
      make: 'ROVER',
      car_make_id: null,
      car_make_name: null,
    }), catalogue);

    expect(walkOff.car_make_id).toBe(0);
    expect(walkOff.car_colour_id).toBe(2);
    expect(message).toContain('Filled in Blue.');
    expect(message).toContain('DVLA make ROVER is not in the car make list.');
  });
});
