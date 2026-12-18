import { CarColourOption, CarMakeOption, CarModelOption, WalkOffDetails } from '../models/walk-off';

export interface VehicleLookupResult {
  registration: string;
  make: string | null;
  colour: string | null;
  fuel_type: string | null;
  year_of_manufacture: number | null;
  tax_status: string | null;
  mot_status: string | null;
  engine_capacity: number | null;
  month_of_first_registration: string | null;
  car_make_id: number | null;
  car_make_name: string | null;
  car_colour_id: number | null;
  car_colour_name: string | null;
  car_model_id: number | null;
  car_model_name: string | null;
}

export interface VehicleCatalogue {
  makes: CarMakeOption[];
  models: CarModelOption[];
  colours: CarColourOption[];
}

export function applyVehicleLookup(walkOff: WalkOffDetails, result: VehicleLookupResult, catalogue: VehicleCatalogue): string {
  const makeId = Number(result?.car_make_id || 0);
  const colourId = Number(result?.car_colour_id || 0);
  const make = catalogue.makes.find(item => Number(item.id) === makeId);
  const colour = catalogue.colours.find(item => Number(item.id) === colourId);
  const makeChanged = !!make && Number(walkOff.car_make_id) !== makeId;
  const colourChanged = !!colour && Number(walkOff.car_colour_id) !== colourId;

  if (make) {
    walkOff.car_make_id = makeId;
    if (makeChanged && !modelFits(walkOff, catalogue, makeId)) {
      walkOff.car_model_id = 0;
    }
  }
  if (colour) {
    walkOff.car_colour_id = colourId;
  }

  const filled = [
    makeChanged ? make?.name : '',
    colourChanged ? colour?.name : '',
  ].filter(Boolean);
  const already = [
    make && !makeChanged ? make.name : '',
    colour && !colourChanged ? colour.name : '',
  ].filter(Boolean);
  const sentences: string[] = [];

  if (filled.length) {
    sentences.push(`Filled in ${filled.join(' and ')}.`);
  }
  if (already.length && filled.length === 0) {
    const verb = already.length === 1 ? 'matches' : 'match';
    sentences.push(`${already.join(' and ')} already ${verb} this registration.`);
  }
  if (!make && result?.make) {
    sentences.push(`DVLA make ${result.make} is not in the car make list.`);
  }
  if (!colour && result?.colour) {
    sentences.push(`DVLA colour ${result.colour} is not in the car colour list.`);
  }
  if (!Number(walkOff.car_model_id)) {
    sentences.push('Choose the model — DVLA does not send one.');
  }

  const facts = [
    titleCase(result?.fuel_type),
    result?.year_of_manufacture ? String(result.year_of_manufacture) : '',
  ].filter(Boolean);
  if (facts.length) {
    sentences.push(`${facts.join(', ')}.`);
  }

  return sentences.join(' ') || 'DVLA returned this vehicle.';
}

function modelFits(walkOff: WalkOffDetails, catalogue: VehicleCatalogue, makeId: number): boolean {
  return catalogue.models.some(model =>
    Number(model.id) === Number(walkOff.car_model_id) && Number(model.car_make_id) === makeId
  );
}

function titleCase(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .replace(/\b[a-z]/g, letter => letter.toUpperCase());
}
