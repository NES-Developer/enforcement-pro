import { from, Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { VehicleLookupResult } from '../../helpers/vehicle-lookup';
import { Injectable } from '@angular/core';
import { AppHttpService } from './app-http.service';
import { DataService } from './data.service';
import { EnviroPost } from '../../models/enviro';
import { AppLog } from '../../models/app-log';
import { ZoneDetection } from '../../models/zone-detection';
import { NotebookEntry } from '../../models/notebook-entry';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
    private baseUrl: string = 'https://app.enforcementpro.co.uk/api/app';

    constructor(
        private appHttp: AppHttpService,
        private data: DataService
    ) {}

    postFPN(data: EnviroPost): Observable<any> {
        return from(this.appHttp.request('POST', `${this.baseUrl}/enviro1`, data, {
            timeoutMs: 45000
        }));
    }

    postFPNImage(enviroId: number, image: string, timestamped = false): Observable<any> {
        return from(this.appHttp.request('POST', `${this.baseUrl}/enviro/images`, {
            enviro_id: enviroId,
            image,
            offence_images_timestamped: timestamped
        }, {
            timeoutMs: 45000
        }));
    }

    postNoteBook(data: NotebookEntry): Observable<any> {
        return this.appHttp.post(`${this.baseUrl}/enviro/notebook`, data);
    }

    lookupVehicle(registration: string): Observable<VehicleLookupResult> {
        return this.appHttp.post(`${this.baseUrl}/vehicle-lookup`, {
            registration_number: registration
        }, {
            timeoutMs: 20000
        }).pipe(
            map((response) => {
                const data = response?.data;
                if (!response?.success || !data) {
                    throw new Error(response?.message || 'Vehicle lookup failed.');
                }
                return data as VehicleLookupResult;
            })
        );
    }

    reviewPhoto(data: { case_key: string; image_key: string; label: string; image: string; offence?: string }): Observable<any> {
        return this.appHttp.post(`${this.baseUrl}/enviro/ai-review`, data, { timeoutMs: 70000 });
    }

    postTrack(data: AppLog): Observable<any> {
        if (data && Object.prototype.hasOwnProperty.call(data, 'zone_id')) {
            delete (data as any).zone_id;
        }

        return this.appHttp.post(`${this.baseUrl}/user/track`, data);
    }

    zoneDetection(data: ZoneDetection): Observable<any> {
        return this.appHttp.post(`${this.baseUrl}/find/zone`, data);
    }

    getRecentFPNs(_user_id?: number): Observable<any> {
        return this.appHttp.get(`${this.baseUrl}/get-recent-fpn`);
    }

    getFPNData(site_id: number): Observable<any> {
        return this.appHttp.get(`${this.baseUrl}/sites/${site_id}/fpn`, {
            timeoutMs: 20000
        }).pipe(
            tap((response) => {
                const key = response?.data?.google_maps_api_key;
                if (key) {
                    this.data.setGoogleKey(key);
                }
            })
        );
    }

    getSites(): Observable<any> {
        return this.appHttp.get(`${this.baseUrl}/sites`);
    }

    getOffenceTypes(site_id: number, id: number): Observable<any> {
        return this.appHttp.get(`${this.baseUrl}/sites/${site_id}/offence/${id}/types`);
    }

    get(endpoint: string): Observable<any> {
        return this.appHttp.get(`${this.baseUrl}/${endpoint}`);
    }

    post(endpoint: string, body: any): Observable<any> {
        return this.appHttp.post(`${this.baseUrl}/${endpoint}`, body);
    }

    put(endpoint: string, body: any): Observable<any> {
        return this.appHttp.put(`${this.baseUrl}/${endpoint}`, body);
    }

    delete(endpoint: string): Observable<any> {
        return this.appHttp.delete(`${this.baseUrl}/${endpoint}`);
    }
}
