export interface CarMakeOption {
  id: number;
  name: string;
}

export interface CarModelOption {
  id: number;
  name: string;
  car_make_id: number;
}

export interface CarColourOption {
  id: number;
  name: string;
  code: string;
}

export class WalkOffDetails {
  vehicle_state: '' | 'stationary' | 'parked' | 'moving' = '';
  clothing_details: string = '';
  offence_type_description: string = '';
  car_make_id: number = 0;
  car_model_id: number = 0;
  car_colour_id: number = 0;
  registration_plate: string = '';
  statement_key: string = '';
}

export interface WalkOffStatement {
  key: string;
  text: string;
}

export const WALK_OFF_STATEMENTS: WalkOffStatement[] = [
  {
    key: 'litter_before_vehicle',
    text: 'I witnessed the person litter on the floor before getting into the driver\'s side of the vehicle',
  },
  {
    key: 'litter_from_vehicle',
    text: 'I witnessed the person litter from the vehicle as they were sat in the driver\'s seat',
  },
  {
    key: 'driver_refused',
    text: 'I approached the vehicle and attempted to engage with the driver to obtain their details. The driver refused to provide any identifying information when asked. I explained the reason for my request, identifying myself and stating the authority under which I operate. Despite this, the individual failed to cooperate.',
  },
  {
    key: 'driver_drove_away',
    text: 'The driver drove away before I could make contact regarding the littering offence. I subsequently reported the matter to the Operational Support Team, who have requested the registered keeper details from the Council through the DVLA.',
  },
];

export const VEHICLE_STATES = [
  { value: 'stationary', label: 'Stationary' },
  { value: 'parked', label: 'Parked' },
  { value: 'moving', label: 'Moving' },
] as const;
