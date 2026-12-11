import { TestBed } from '@angular/core/testing';

import { GeocodingService, postalCodeFromGeocode } from './geocoding.service';
import { DataService } from './enforcementpro/data.service';
import { GoogleMapsLoaderService } from './google-maps-loader.service';

describe('GeocodingService', () => {
  let service: GeocodingService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        GeocodingService,
        { provide: DataService, useValue: { getGoogleKey: () => 'test-key' } },
        { provide: GoogleMapsLoaderService, useValue: { load: async () => undefined } },
      ]
    });
    service = TestBed.inject(GeocodingService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('reads the postal code from a Google address component', () => {
    expect(postalCodeFromGeocode({
      address_components: [
        { long_name: 'Bristol', types: ['postal_town'] },
        { long_name: 'bs1 4dj', short_name: 'bs1 4dj', types: ['postal_code'] },
      ],
      formatted_address: '10 High Street, Bristol BS1 4DJ, UK',
    })).toBe('BS1 4DJ');
  });

  it('reads a postal code from the formatted address when Google omits the component', () => {
    expect(postalCodeFromGeocode({
      formatted_address: '10 High Street, Bristol BS14DJ, UK',
    })).toBe('BS1 4DJ');
  });

  it('leaves the postal code blank when Google has neither a component nor a postcode', () => {
    expect(postalCodeFromGeocode({
      formatted_address: 'High Street, Bristol, UK',
    })).toBe('');
  });
});
