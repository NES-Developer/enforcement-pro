import { Injectable } from '@angular/core';
import { SiteOffence } from '../../models/site-offence';
import { Offence } from '../../models/offence';
import { OffenceGroup } from '../../models/offence-group';
import { AddressVerifiedBy } from '../../models/address-verified-by';
import { Ethnicity } from '../../models/ethnicity';
import { IDShown } from '../../models/id-shown';
import { OffenceLocationSuffix } from '../../models/offence-location-suffix';
import { OffenceHow } from '../../models/offence-how';
import { Weather } from '../../models/weather';
import { Visibility } from '../../models/visibility';
import { POIPrefix } from '../../models/poi-prefix';
import { EnviroPost } from '../../models/enviro';
import { Salutation } from '../../models/salutation';
import { Zone } from '../../models/zone';
import { Site } from '../../models/site';
import { Build } from '../../models/build';
import { HairColour } from '../../models/hair_colour';
import { CarColourOption, CarMakeOption, CarModelOption } from '../../models/walk-off';

export interface OfflineTicketTemplate {
    id: number;
    name: string;
    offence_group_ids: number[];
    logo_width: number;
    template: string;
}
import { ensureWalkOff } from '../../helpers/walk-off';
import { NotebookEntry } from '../../models/notebook-entry';
import {
    emptyNotebookGate,
    issuedIdentity,
    mergeServerNotebooks,
    normaliseNotebookGate,
    NotebookGate,
    OffenderPlace,
    placeFromEnviro,
    preferPlace,
    recordIssuedFpn,
    satisfyNotebook,
    serverNotebookFromFpn,
    draftFromPlace,
    offender2DraftIsActive,
    placeFromServerFpn,
    canStartOffender2FromOutstanding,
    sameIssuedTicket,
} from '../../helpers/notebook-gate';
import { findFirstMissingNotebookField } from '../../helpers/fpn-core-validation';
import { AppLog } from '../../models/app-log';
import { Login } from '../../models/login';
import { PatrolSession } from '../../models/patrol-session';
import { BehaviorSubject, Observable } from 'rxjs';

//Storage
// import { Storage } from '@ionic/storage';
import { Storage } from '@ionic/storage-angular';

import { User } from 'src/app/models/user';

export type ZoneDetectionStatusCode = 'idle' | 'not_in_zone' | 'network' | 'error';

export interface ZoneDetectionStatus {
    code: ZoneDetectionStatusCode;
    message: string;
    updated_at: string;
}


@Injectable({
  providedIn: 'root'
})
export class DataService {

    // private _storage: Storage | null = null;
    private _storage!: Storage;

    private _ready = false;
    private _initPromise: Promise<void> | null = null;
    private dataHydrated: Promise<void>;
    private readonly storageInitTimeoutMs = 4000;
    private readonly hydrationTimeoutMs = 8000;


    private last_fpn_id: number = 0;



    private live_url: string = 'https://app.enforcementpro.co.uk';
    private dev_url: string = 'https://app.enforcementpro.co.uk';
    private google_key: string = 'AIzaSyArU_KfqFdnmzBy7Rl0KcMJ4JjCQX65kTI';
    private api_app_version: string = '';
    private api_app_url: string = 'https://drive.google.com/file/d/15KLQYvY5-qyyTNBI4WlGiDpPZ6m9yLns/view';

    private token: string = '';
    private user: any = {};

    private enviro_post: EnviroPost;
    private notebook_gate: NotebookGate = emptyNotebookGate();
    private offender2_draft = false;
    private app_log: AppLog;
    private patrol_session: PatrolSession | null = null;
    private login: Login;
    private selected_site: any;
    private selected_zone: any;
    private zone_detection_status: ZoneDetectionStatus = this.emptyZoneDetectionStatus();
    private posted_fpn_count = 0;

    private enviro_que: EnviroPost[] = [];
    private site_offences: SiteOffence[] = [];
    private offence_how: OffenceHow[] = [];
    private offences: Offence[] = [];
    private selected_offence!: Offence;
    private offence_groups: OffenceGroup[] = [];
    private address_verifed_by: AddressVerifiedBy[] = [];
    private id_shown: IDShown[] = [];
    private offence_location_suffix: OffenceLocationSuffix[] = [];
    private weather: Weather[] = [];
    private visibility: Visibility[] = [];
    private poi_prefix: POIPrefix[] = [];
    private zones: Zone[] = [];
    private salutations: Salutation[] = [];
    private builds: Build[] = [];
    private hair_colours: HairColour[] = [];
    private car_makes: CarMakeOption[] = [];
    private car_models: CarModelOption[] = [];
    private car_colours: CarColourOption[] = [];
    // private notebook: NotebookEntry[] = [];

    private ethnicities: any[] = [];
    private sites: any[] = [];
    private offence_types: any[] = [];

    private fpn_number_offline_printer: any[] = [];
    private offline_tickets: OfflineTicketTemplate[] = [];
    private offline_logo = '';
    private offline_logo_width = 250;
    private tracking_queue: AppLog[] = [];
    private selectedZoneSubject = new BehaviorSubject<any>(null);
    private zoneDetectionStatusSubject = new BehaviorSubject<ZoneDetectionStatus>(this.zone_detection_status);
    
    constructor(
        private storage: Storage
    ) {
        this.enviro_post = new EnviroPost();
        this.app_log = new AppLog();
        this.patrol_session = null;
        this.login = new Login();

        this.hydrateSessionFromBrowserStorage();
        this.dataHydrated = this.bootstrap();
    }

    async init() {
        if (this._ready) {
            return;
        }

        if (!this._initPromise) {
            this._initPromise = this.createStorage();
        }

        await this._initPromise;
    }

    async waitUntilHydrated(): Promise<void> {
        try {
            await this.withTimeout(this.dataHydrated, this.hydrationTimeoutMs);
        } catch (error) {
            console.warn('Storage hydration timed out; using browser storage.', error);
            this.hydrateSessionFromBrowserStorage();
        }
    }

    private async bootstrap(): Promise<void> {
        try {
            await this.init();
            await this.withTimeout(this.loadFromLocalStorage(), this.hydrationTimeoutMs);
        } catch (error) {
            console.warn('Storage hydration failed; using browser storage.', error);
            this.hydrateSessionFromBrowserStorage();
        }
    }

    private async createStorage(): Promise<void> {
        const createPromise = this.storage.create();

        try {
            this._storage = await this.withTimeout(createPromise, this.storageInitTimeoutMs);
        } catch (error) {
            console.warn('Ionic Storage init timed out; continuing with localStorage.', error);
            createPromise.then((storage) => {
                this._storage = storage;
            }).catch(() => undefined);
        } finally {
            this._ready = true;
        }
    }

    private async loadFromLocalStorage() {
        this.selected_site = await this.loadObjectFromLocalStorage('selected_site') ?? this.selected_site;
        this.selected_zone = await this.loadObjectFromLocalStorage('selected_zone') ?? this.selected_zone;
        this.selectedZoneSubject.next(this.selected_zone);
        this.login = await this.loadObjectFromLocalStorage('login') ?? this.login;
        this.user = await this.loadObjectFromLocalStorage('user') ?? this.user ?? {};
        this.token = (await this.loadStringFromLocalStorage('token')) || this.token || '';

        // Load each data array from localStorage if available
        this.weather = await this.loadArrayFromLocalStorage('weather');
        this.visibility = await this.loadArrayFromLocalStorage('visibility');
        this.poi_prefix = await this.loadArrayFromLocalStorage('poi_prefix');
        this.zones = await this.loadArrayFromLocalStorage('zones');
        this.salutations = await this.loadArrayFromLocalStorage('salutations');
        this.builds = await this.loadArrayFromLocalStorage('builds');
        this.hair_colours = await this.loadArrayFromLocalStorage('hair_colours');
        this.car_makes = await this.loadArrayFromLocalStorage('car_makes');
        this.car_models = await this.loadArrayFromLocalStorage('car_models');
        this.car_colours = await this.loadArrayFromLocalStorage('car_colours');        
        this.enviro_que = await this.loadArrayFromLocalStorage('enviro_que');
        this.site_offences = await this.loadArrayFromLocalStorage('site_offences');
        this.offence_how = await this.loadArrayFromLocalStorage('offence_how');
        this.offences = await this.loadArrayFromLocalStorage('offences');
        this.offence_groups = await this.loadArrayFromLocalStorage('offence_groups');
        this.address_verifed_by = await this.loadArrayFromLocalStorage('address_verifed_by');
        this.id_shown = await this.loadArrayFromLocalStorage('id_shown');
        this.offence_location_suffix = await this.loadArrayFromLocalStorage('offence_location_suffix');
        this.ethnicities = await this.loadArrayFromLocalStorage('ethnicities');
        this.sites = await this.loadArrayFromLocalStorage('sites');
        this.offence_types = await this.loadArrayFromLocalStorage('offence_types');
        this.fpn_number_offline_printer = await this.loadArrayFromLocalStorage('fpn_number_offline_printer');
        this.offline_tickets = this.normaliseOfflineTickets(await this.loadArrayFromLocalStorage('offline_ticket_templates'));
        this.applyStoredLogo(await this.loadObjectFromLocalStorage('offline_logo'));
        this.tracking_queue = await this.loadArrayFromLocalStorage('tracking_queue');

        this.enviro_post = await this.loadObjectFromLocalStorage('enviro_post') ?? this.enviro_post;
        this.notebook_gate = normaliseNotebookGate(await this.loadObjectFromLocalStorage('notebook_gate') ?? this.notebook_gate);
        const offender2Flag = await this.loadStringFromLocalStorage('offender2_draft');
        if (offender2Flag === '1' || offender2Flag === '0') {
            this.offender2_draft = offender2Flag === '1';
        }
        this.app_log = await this.loadObjectFromLocalStorage('app_log') ?? this.app_log;
        this.removeAppLogZoneId(this.app_log);
        this.patrol_session = await this.loadObjectFromLocalStorage('patrol_session') ?? this.patrol_session;
        this.zone_detection_status = await this.loadObjectFromLocalStorage('zone_detection_status') || this.emptyZoneDetectionStatus();
        this.zoneDetectionStatusSubject.next(this.zone_detection_status);

        this.posted_fpn_count = Number(await this.loadStringFromLocalStorage('posted_fpn_count')) || 0;

        this.api_app_version = await this.loadStringFromLocalStorage('api_app_version');
        this.api_app_url = await this.loadStringFromLocalStorage('api_app_url');
        this.last_fpn_id = await this.loadIntFromLocalStorage('last_fpn_id');
        const storedGoogleKey = await this.loadStringFromLocalStorage('google_key');
        if (storedGoogleKey) {
            this.google_key = storedGoogleKey;
        }
    }

    /* ------------------------ LOAD FUNCTIONS ------------------------ */

    private async loadIntFromLocalStorage(key: string) {
        await this.init();

        const storage = this._storage;
        let val: any = null;

        if (storage) {
            val = await storage.get(key);
        }

        if (val === null || val === undefined) {
            // fallback to browser localStorage
            val = localStorage.getItem(key);
        }

        if (val === null || val === undefined || val === '') return 0;

        const num = parseInt(val, 10);
        return Number.isNaN(num) ? 0 : num;
    }

    private async loadStringFromLocalStorage(key: string): Promise<string> {
        await this.init();

        const storage = this._storage;
        let val: any = null;

        if (storage) {
            val = await storage.get(key);
        }

        if (val === null || val === undefined) {
            val = localStorage.getItem(key);
        }

        return val ?? '';
    }

    private async loadObjectFromLocalStorage(key: string): Promise<any> {
        await this.init();

        const storage = this._storage;
        let raw: any = null;

        if (storage) {
            raw = await storage.get(key);
        }

        if (!raw) {
            raw = localStorage.getItem(key);
        }
        if (!raw) return null;

        try {
            // If Ionic stored a real object already, just return it
            if (typeof raw === 'object') {
                return raw;
            }

            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    private async loadArrayFromLocalStorage(key: string): Promise<any[]> {
        await this.init();

        const storage = this._storage;
        let raw: any = null;

        if (storage) {
            raw = await storage.get(key);
        }

        if (!raw) {
            raw = localStorage.getItem(key);
        }
        if (!raw) return [];

        try {
            if (Array.isArray(raw)) {
                return raw;
            }

            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    /* ------------------------ SAVE FUNCTIONS ------------------------ */

    private async saveIntToLocalStorage(key: string, data: number) {
        await this.init();

        const storage = this._storage;
        const str = data.toString();

        if (storage) {
            await storage.set(key, str);
        }

        // best-effort browser mirror
        this.safeSetLocalStorage(key, str);
    }

    private async saveStringToLocalStorage(key: string, data: string) {
        await this.init();

        const storage = this._storage;
        const value = data ?? '';

        if (storage) {
            await storage.set(key, value);
        }

        this.safeSetLocalStorage(key, value);
    }

    private async saveObjectToLocalStorage(key: string, data: any) {
        await this.init();

        const storage = this._storage;
        const json = JSON.stringify(data);

        if (storage) {
            await storage.set(key, data); // you can store object directly in Ionic
        }

        // localStorage only understands strings
        this.safeSetLocalStorage(key, json);
    }

    private async saveArrayToLocalStorage(key: string, data: any[]) {
        await this.init();

        const storage = this._storage;
        const json = JSON.stringify(data);

        if (storage) {
            await storage.set(key, data); // store array directly
        }

        this.safeSetLocalStorage(key, json);
    }


    /* ------------------------ Config FUNCTIONS ------------------------ */

    private lastStorageWarning: string | null = null;

    private safeSetLocalStorage(key: string, value: string | null | undefined) {
        try {
            if (value === null || value === undefined) {
                localStorage.removeItem(key);
            } else {
                localStorage.setItem(key, value);
            }
        } catch (e) {
            this.lastStorageWarning = 'Device storage is full. Queued FPNs may be lost if you close the app.';
            console.warn('localStorage set failed for key:', key, e);
        }
    }

    consumeStorageWarning(): string | null {
        const warning = this.lastStorageWarning;
        this.lastStorageWarning = null;
        return warning;
    }
    



    
    setLastFpnId(last_fpn_id: number): void {
        this.last_fpn_id = last_fpn_id;
        this.saveIntToLocalStorage('last_fpn_id', this.last_fpn_id);
    }

    setApiAppVersion(api_app_version: string): void {
        this.api_app_version = api_app_version;
        this.saveStringToLocalStorage('api_app_version', this.api_app_version);
    }


    setApiAppUrl(api_app_url: string): void {
        this.api_app_url = api_app_url;
        this.saveStringToLocalStorage('api_app_url', this.api_app_url);
    }

    setEnviroPost(enviro_post: EnviroPost): void {
        this.enviro_post = enviro_post;
        this.saveObjectToLocalStorage('enviro_post', this.enviro_post);
    }

    getNotebookGate(): NotebookGate {
        return normaliseNotebookGate(this.notebook_gate);
    }

    isOffender2Draft(): boolean {
        return offender2DraftIsActive(this.offender2_draft, this.enviro_post);
    }

    setOffender2Draft(active: boolean): void {
        this.offender2_draft = !!active;
        this.saveStringToLocalStorage('offender2_draft', this.offender2_draft ? '1' : '0');
    }

    noteFpnIssued(source: EnviroPost, response: any, isOffender2: boolean): void {
        const match = issuedIdentity(source, response);
        let gate = this.getNotebookGate();

        if (isOffender2) {
            gate = {
                ...gate,
                outstanding: gate.outstanding.map((item) => ({ ...item, allowsOffender2: false })),
            };
            this.setOffender2Draft(false);
        }

        if (!findFirstMissingNotebookField(source)) {
            this.setNotebookGate(satisfyNotebook(gate, match));
            return;
        }

        const existing = gate.outstanding.find((item) => sameIssuedTicket(item, match));
        const remaining = gate.outstanding.filter((item) => !sameIssuedTicket(item, match));
        this.setNotebookGate(recordIssuedFpn(gate, {
            enviroId: match.enviroId || existing?.enviroId || 0,
            fpnNumber: match.fpnNumber || existing?.fpnNumber || '',
            localId: match.localId || existing?.localId || '',
            allowsOffender2: isOffender2 ? false : (existing ? existing.allowsOffender2 : remaining.length === 0),
            place: preferPlace(placeFromEnviro(source), existing?.place),
        }, isOffender2));
    }

    satisfyOutstandingNotebook(match: { enviroId?: number; fpnNumber?: string; localId?: string }): void {
        this.setNotebookGate(satisfyNotebook(this.notebook_gate, {
            enviroId: match.enviroId || 0,
            fpnNumber: match.fpnNumber || '',
            localId: match.localId || '',
        }));
    }

    syncNotebookGate(fpns: any[]): void {
        const server = (fpns || []).map((fpn) => serverNotebookFromFpn(fpn));
        this.setNotebookGate(mergeServerNotebooks(this.notebook_gate, server));
    }

    beginOffender2Draft(place: OffenderPlace): EnviroPost {
        const draft = draftFromPlace(place);
        const officerId = Number(this.user?.id) || 0;
        if (officerId > 0) {
            draft.officer_id = officerId;
        }

        this.setEnviroPost(draft);
        this.setOffender2Draft(true);

        const zone = this.findZoneById(Number(place.zoneId));
        if (zone) {
            this.setSelectedZone(zone);
        } else if (Number(place.zoneId) > 0) {
            this.setSelectedZone({
                id: Number(place.zoneId),
                name: place.townArea || 'Zone',
                site_id: place.siteId,
            });
        }

        return draft;
    }

    startSecondOffender(fpn?: any): boolean {
        if (this.isOffender2Draft()) {
            return true;
        }

        const gate = this.getNotebookGate();
        if (!canStartOffender2FromOutstanding(gate)) {
            return false;
        }

        const stored = gate.outstanding[0]?.place;
        const place = fpn ? preferPlace(stored, placeFromServerFpn(fpn)) : stored;
        this.beginOffender2Draft(place);
        return true;
    }

    saveQueuedNotebook(localId: string, notebook: NotebookEntry, complete = false): boolean {
        const index = this.enviro_que.findIndex((item) => item.local_id === localId);
        if (index < 0) {
            return false;
        }

        this.enviro_que[index].notebook_entries = notebook;
        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
        if (complete) {
            this.satisfyOutstandingNotebook({
                localId,
                enviroId: this.enviro_que[index].enviro_id,
                fpnNumber: this.enviro_que[index].fpn_number,
            });
        }
        return true;
    }

    private setNotebookGate(gate: NotebookGate): void {
        this.notebook_gate = normaliseNotebookGate(gate);
        this.saveObjectToLocalStorage('notebook_gate', this.notebook_gate);
    }

    setAppLog(app_log: AppLog): void {
        this.removeAppLogZoneId(app_log);
        this.app_log = app_log;
        this.saveObjectToLocalStorage('app_log', this.app_log);
    }

    setPatrolSession(patrol_session: PatrolSession | null): void {
        this.patrol_session = patrol_session;
        this.saveObjectToLocalStorage('patrol_session', this.patrol_session);
    }

    setTrackingQueue(tracking_queue: AppLog[]): void {
        this.tracking_queue = tracking_queue || [];
        this.saveArrayToLocalStorage('tracking_queue', this.tracking_queue);
    }

    pushTrackingQueue(app_log: AppLog): void {
        this.removeAppLogZoneId(app_log);
        this.tracking_queue.push(app_log);

        if (this.tracking_queue.length > 250) {
            this.tracking_queue = this.tracking_queue.slice(this.tracking_queue.length - 250);
        }

        this.saveArrayToLocalStorage('tracking_queue', this.tracking_queue);
    }

    setSelectedSite(selected_site: any): void {
        this.selected_site = selected_site;
        this.saveObjectToLocalStorage('selected_site', this.selected_site);
    }

    setSelectedZone(selected_zone: any): void {
        this.selected_zone = selected_zone;
        this.saveObjectToLocalStorage('selected_zone', this.selected_zone);
        this.selectedZoneSubject.next(this.selected_zone);

        const selectedZoneId = Number(this.selected_zone?.id);

        if (selectedZoneId > 0 && !this.zones.some(zone => Number(zone.id) === selectedZoneId)) {
            this.zones = [this.selected_zone, ...this.zones];
            this.saveArrayToLocalStorage('zones', this.zones);
        }
    }

    setZoneDetectionStatus(status: ZoneDetectionStatus): void {
        this.zone_detection_status = {
            code: status.code,
            message: status.message || '',
            updated_at: status.updated_at || new Date().toISOString()
        };
        this.saveObjectToLocalStorage('zone_detection_status', this.zone_detection_status);
        this.zoneDetectionStatusSubject.next(this.zone_detection_status);
    }

    clearZoneDetectionStatus(): void {
        this.setZoneDetectionStatus(this.emptyZoneDetectionStatus());
    }

    setLogin(login: any): void {

        // this.token = token;
        // this.saveObjectToLocalStorage('user', this.token);

        // this.user = user;
        // this.saveObjectToLocalStorage('user', this.user);

        this.login = login;
        this.saveObjectToLocalStorage('login', this.login);

    }

    setUser(user: User): void {
        this.user = user;
        this.saveObjectToLocalStorage('user', this.user);
    }

    setToken(token: string): void {
        this.token = token;
        this.saveStringToLocalStorage('token', this.token);
    }

    setSites(sites: any): void {
        this.sites = sites;
        this.saveArrayToLocalStorage('sites', this.sites);
    }

    applyFPNData(data: any): void {
        const payload = this.fpnPayload(data);

        this.removeEnviroLookUps();

        this.setSalutations(payload.salutations);
        this.setFPNNumberOfflinePrinter(payload.fpn_number_offline_printer);
        this.setBuilds(this.firstLookupArray(payload.builds, payload.offender_builds));
        this.setHairColors(this.firstLookupArray(payload.hair_colors, payload.hair_colours));
        this.setZones(payload.zones);
        this.setOffenceHow(payload.offence_how);
        this.setOffenceLocationSuffix(payload.offence_location_suffix);
        this.setAddressVerifiedBy(payload.address_verified_via);
        this.setEthnicities(payload.ethnicities);
        this.setIdShown(payload.id_shown);
        this.setWeather(this.firstLookupArray(payload.weathers, payload.weather));
        this.setVisibility(this.firstLookupArray(payload.visibility, payload.visibilities));
        this.setPOIPrefix(payload.poi_prefix);
        if (Array.isArray(payload.car_makes)) {
            this.setCarMakes(payload.car_makes);
        }
        if (Array.isArray(payload.car_models)) {
            this.setCarModels(payload.car_models);
        }
        const colours = this.firstLookupArray(payload.car_colours, payload.car_colors);
        if (colours.length > 0 || Array.isArray(payload.car_colours) || Array.isArray(payload.car_colors)) {
            this.setCarColours(colours);
        }

        const siteOffences = this.asLookupArray(payload.site_offences);
        this.setSiteOffences(siteOffences);

        const offences = this.extractOffencesFromSiteOffences(siteOffences);
        this.setOffences(offences);
        this.setOffenceGroups(this.extractOffenceGroupsFromOffences(offences));

        if (payload.offline_tickets && typeof payload.offline_tickets === 'object') {
            this.setOfflineTickets(payload.offline_tickets.items);
            this.cacheOfflineLogo(payload.offline_tickets.logo_url || '', Number(payload.offline_tickets.logo_width) || 250);
        }
    }

    getOfflineTickets(): OfflineTicketTemplate[] {
        return this.offline_tickets || [];
    }

    pickOfflineTicket(offenceGroupId: number): OfflineTicketTemplate | null {
        const items = this.getOfflineTickets();
        const groupId = Number(offenceGroupId) || 0;
        const specific = items.find((item) => item.offence_group_ids.includes(groupId));
        if (specific) {
            return specific;
        }

        return items.find((item) => item.offence_group_ids.length === 0) || null;
    }

    getOfflineLogo(): string {
        return this.offline_logo || '';
    }

    getOfflineLogoWidth(): number {
        return this.offline_logo_width > 0 ? this.offline_logo_width : 250;
    }

    private setOfflineTickets(items: any): void {
        this.offline_tickets = this.normaliseOfflineTickets(items);
        void this.saveArrayToLocalStorage('offline_ticket_templates', this.offline_tickets);
    }

    private normaliseOfflineTickets(items: any): OfflineTicketTemplate[] {
        if (!Array.isArray(items)) {
            return [];
        }

        return items
            .filter((item) => typeof item?.template === 'string' && item.template.trim() !== '')
            .map((item) => ({
                id: Number(item.id) || 0,
                name: String(item.name || 'Ticket'),
                offence_group_ids: Array.isArray(item.offence_group_ids)
                    ? item.offence_group_ids.map((id: any) => Number(id)).filter((id: number) => id > 0)
                    : [],
                logo_width: Number(item.logo_width) || 250,
                template: String(item.template),
            }));
    }

    private applyStoredLogo(stored: any): void {
        if (stored && typeof stored.dataUrl === 'string' && stored.dataUrl.startsWith('data:image/')) {
            this.offline_logo = stored.dataUrl;
        } else if (stored && typeof stored.url === 'string') {
            this.offline_logo = stored.url;
        }
        const width = Number(stored?.width);
        if (width > 0) {
            this.offline_logo_width = width;
        }
    }

    private cacheOfflineLogo(url: string, width: number): void {
        this.offline_logo_width = width > 0 ? width : 250;
        const logoUrl = String(url || '').trim();
        if (!logoUrl) {
            this.offline_logo = '';
            void this.saveObjectToLocalStorage('offline_logo', { url: '', dataUrl: '', width: this.offline_logo_width });
            return;
        }

        const cached = this.readBrowserObject('offline_logo');
        if (cached?.url === logoUrl && typeof cached.dataUrl === 'string' && cached.dataUrl.startsWith('data:image/')) {
            this.offline_logo = cached.dataUrl;
            return;
        }

        this.offline_logo = logoUrl;
        fetch(logoUrl)
            .then((response) => {
                if (!response.ok) {
                    throw new Error('logo');
                }
                return response.blob();
            })
            .then((blob) => new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result || ''));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(blob);
            }))
            .then((dataUrl) => {
                if (!dataUrl.startsWith('data:image/')) {
                    return;
                }
                this.offline_logo = dataUrl;
                void this.saveObjectToLocalStorage('offline_logo', {
                    url: logoUrl,
                    dataUrl,
                    width: this.offline_logo_width,
                });
            })
            .catch(() => undefined);
    }

    setSalutations(salutations: Salutation[]): void {
        this.salutations = this.asLookupArray(salutations);
        this.saveArrayToLocalStorage('salutations', this.salutations);
    }

    setBuilds(builds: Build[]): void {
        this.builds = this.normalizeMachineLookups(builds);
        this.saveArrayToLocalStorage('builds', this.builds);
    }

    setCarMakes(car_makes: CarMakeOption[]): void {
        this.car_makes = car_makes || [];
        this.saveArrayToLocalStorage('car_makes', this.car_makes);
    }

    setCarModels(car_models: CarModelOption[]): void {
        this.car_models = car_models || [];
        this.saveArrayToLocalStorage('car_models', this.car_models);
    }

    setCarColours(car_colours: CarColourOption[]): void {
        this.car_colours = car_colours || [];
        this.saveArrayToLocalStorage('car_colours', this.car_colours);
    }

    setHairColors(hair_colours: HairColour[]): void {
        this.hair_colours = this.normalizeMachineLookups(hair_colours);
        this.saveArrayToLocalStorage('hair_colours', this.hair_colours);
    }

    setSiteOffences(site_offences: SiteOffence[]): void {
        this.site_offences = site_offences || [];
        this.saveArrayToLocalStorage('site_offences', this.site_offences);
    }

    setFPNNumberOfflinePrinter(fpn_number_offline_printer: any[]): void {
        const existing = this.fpn_number_offline_printer || [];
        const seen = new Set(existing.map((item: any) => item?.fpn_number).filter(Boolean));

        for (const item of fpn_number_offline_printer || []) {
            if (item?.fpn_number && !seen.has(item.fpn_number)) {
                existing.push(item);
                seen.add(item.fpn_number);
            }
        }

        this.fpn_number_offline_printer = existing;
        this.saveArrayToLocalStorage('fpn_number_offline_printer', this.fpn_number_offline_printer);
    }

    setEnviroQue(enviro_que: EnviroPost[]): void {
        this.enviro_que = enviro_que || [];
        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
    }

    setOffenceHow(offence_how: OffenceHow[]): void {
        this.offence_how = this.normalizeMachineLookups(offence_how);
        this.saveArrayToLocalStorage('offence_how', this.offence_how);
    }

    setOffences(offences: Offence[]): void {
        this.offences = offences || [];
        this.saveArrayToLocalStorage('offences', this.offences);
    }

    setOffenceGroups(offence_groups: OffenceGroup[]): void {
        this.offence_groups = offence_groups || [];
        this.saveArrayToLocalStorage('offence_groups', this.offence_groups);
    }

    setAddressVerifiedBy(address_verifed_by: AddressVerifiedBy[]): void {
        this.address_verifed_by = this.normalizeMachineLookups(address_verifed_by);
        this.saveArrayToLocalStorage('address_verifed_by', this.address_verifed_by);
    }

    setIDShown(id_shown: IDShown[]): void {
        this.id_shown = id_shown || [];
        this.saveArrayToLocalStorage('id_shown', this.id_shown);
    }


    setWeather(weather: Weather[]): void {
        this.weather = this.normalizeMachineLookups(weather);
        this.saveArrayToLocalStorage('weather', this.weather);
    }


    setVisibility(visibility: Visibility[]): void {
        this.visibility = this.normalizeVisibilityLookups(visibility);
        this.saveArrayToLocalStorage('visibility', this.visibility);
    }


    setPOIPrefix(poi_prefix: POIPrefix[]): void {
        this.poi_prefix = this.normalizeMachineLookups(poi_prefix);
        this.saveArrayToLocalStorage('poi_prefix', this.poi_prefix);
    }

    setZones(zone: Zone[]): void {
        this.zones = this.asLookupArray(zone);
        this.saveArrayToLocalStorage('zones', this.zones);
    }

    setOffenceLocationSuffix(offence_location_suffix: OffenceLocationSuffix[]): void {
        this.offence_location_suffix = this.normalizeMachineLookups(offence_location_suffix);
        this.saveArrayToLocalStorage('offence_location_suffix', this.offence_location_suffix);
    }

    setEthnicities(ethnicities: Ethnicity[]): void {
        this.ethnicities = this.normalizeMachineLookups(ethnicities);
        this.saveArrayToLocalStorage('ethnicities', this.ethnicities);
    }

    setIdShown(id_shown: IDShown[]): void {
        this.id_shown = this.normalizeMachineLookups(id_shown);
        this.saveArrayToLocalStorage('id_shown', this.id_shown);
    }

    setOffenceType(data: any): void {
        this.offence_types = data.offence_types || [];
        this.saveArrayToLocalStorage('offence_types', this.offence_types);
    }

    pushEnviroQue(): void {
        this.enviro_que.push(this.enviro_post);
        this.enviro_post = new EnviroPost();

        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
        this.saveObjectToLocalStorage('enviro_post', this.enviro_post);

    }

    pushEnviroQueItem(enviro_post: EnviroPost): void {
        this.enviro_que.push(enviro_post);
        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
    }

    spliceEnviroQue(enviro_post: EnviroPost): void {
        let index = this.enviro_que.indexOf(enviro_post);
        if (index < 0 && enviro_post?.local_id) {
            index = this.enviro_que.findIndex(item => item.local_id === enviro_post.local_id);
        }
        if (index < 0 && enviro_post?.enviro_id) {
            index = this.enviro_que.findIndex(item => item.enviro_id === enviro_post.enviro_id);
        }
        if (index > -1) {
          this.enviro_que.splice(index, 1);
        }
        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
    }

    spliceOffenceImageEnviroPost(enviro_image: string): void {
        const index = this.enviro_post.offence_images.indexOf(enviro_image);
        if (index > -1) {
          this.enviro_post.offence_images.splice(index, 1);
        }
        this.saveObjectToLocalStorage('enviro_post', this.enviro_post);
    }

    spliceOffenceImageEnviroQue(enviro_data: EnviroPost): EnviroPost {

        this.spliceEnviroQue(enviro_data);

        let delete_image = enviro_data.offence_images[enviro_data.offence_images.length - 1]

        const index = enviro_data.offence_images.indexOf(delete_image);

        if (index > -1) {
            enviro_data.offence_images.splice(index, 1);
        }

        this.enviro_que.push(enviro_data);

        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);

        return enviro_data;
    }

    spliceFPNNumberOfflinePrinter(fpn_number_and_barcode: any): void {
        const index = this.fpn_number_offline_printer.findIndex((item: any) =>
            item === fpn_number_and_barcode
            || (item?.fpn_number && item.fpn_number === fpn_number_and_barcode?.fpn_number)
        );
        if (index > -1) {
            this.fpn_number_offline_printer.splice(index, 1);
        }
        this.saveArrayToLocalStorage('fpn_number_offline_printer', this.fpn_number_offline_printer);
    }

    takeFPNNumberOfflinePrinter(): any | null {
        const next = this.fpn_number_offline_printer[0] || null;
        if (next) {
            this.spliceFPNNumberOfflinePrinter(next);
        }
        return next;
    }

    addFpnNumberAndBarcodeQue(fpn_number: string, barcode: string, index: number): void {
        this.enviro_que[index].fpn_number = fpn_number;
        this.enviro_que[index].barcode = barcode;
    }

    checkApiAppVersion(): boolean {
        return this.api_app_version !== '';
    }

    checkApiAppVersionAndUrl(): boolean {
        return this.api_app_version !== '' && this.api_app_url !== '';
    }

    checkNoteBookEntriesData(): boolean {
        return this.builds.length > 0
            && this.hair_colours.length > 0
            && this.ethnicities.length > 0
            && this.weather.length > 0
            && this.visibility.length > 0;
    }
      
    checkSelectedSite(): boolean {
        return !!this.selected_site?.id;
    }

    checkSelectedZone(): boolean {
        return !!this.selected_zone?.id;
    }

    checkLogin(): boolean {
        return this.login !== null;
    }

    checkOffenceType(): boolean {
        return this.offence_types.length > 0;
    }

    checkSites(): boolean {
        return this.sites.length > 0;
    }

    checkFPNData(): boolean {
        return this.ethnicities.length > 0
            && this.site_offences.length > 0
            && this.address_verifed_by.length > 0
            && this.id_shown.length > 0
            && this.checkNoteBookEntriesData();
    }

    checkAppLog(): boolean {
        return this.app_log !== null && this.app_log.lat !== null && this.app_log.lng !== null;
    }

    getLastFpnId(): number {
        return this.last_fpn_id;
    }

    getGoogleKey(): string {
        return this.google_key;
    }

    setGoogleKey(google_key: string): void {
        const key = (google_key || '').trim();
        if (!key || key === this.google_key) {
            return;
        }
        this.google_key = key;
        this.saveStringToLocalStorage('google_key', this.google_key);
    }

    getApiAppUrl(): string {
        return this.api_app_url;
    }

    getApiAppVersion(): string {
        return this.api_app_version;
    }

    getUrl(): string {
        return this.dev_url;
    }

    getSalutations(): Salutation[] {
        return this.salutations;
    }

    getBuilds(): Build[] {
        return this.builds;
    }

    getHairColours(): HairColour[] {
        return this.hair_colours;
    }

    getCarMakes(): CarMakeOption[] {
        return this.car_makes;
    }

    getCarModels(): CarModelOption[] {
        return this.car_models;
    }

    getCarColours(): CarColourOption[] {
        return this.car_colours;
    }

    getEnviroPost(): EnviroPost {
        if (!this.enviro_post) {
            this.enviro_post = new EnviroPost();
        }
        if (!this.enviro_post.notebook_entries) {
            this.enviro_post.notebook_entries = new NotebookEntry();
        }
        if (!Array.isArray(this.enviro_post.offence_images)) {
            this.enviro_post.offence_images = [];
        }
        if (String(this.enviro_post.subject_type || '').trim().toLowerCase() === 'walkoff') {
            this.enviro_post.subject_type = 'walkoff';
        } else {
            this.enviro_post.subject_type = 'offender';
        }
        ensureWalkOff(this.enviro_post);
        return this.enviro_post;
    }

    getPostedFpnCount(): number {
        return this.posted_fpn_count;
    }

    incrementPostedFpnCount(): number {
        this.posted_fpn_count += 1;
        this.saveStringToLocalStorage('posted_fpn_count', String(this.posted_fpn_count));
        return this.posted_fpn_count;
    }

    resetPostedFpnCount(): void {
        this.posted_fpn_count = 0;
        this.saveStringToLocalStorage('posted_fpn_count', '0');
    }

    getAppLog(): AppLog {
        if (!this.app_log) {
            this.app_log = new AppLog();
        }

        this.removeAppLogZoneId(this.app_log);
        return this.app_log;
    }

    getZoneDetectionStatus(): ZoneDetectionStatus {
        return this.zone_detection_status || this.emptyZoneDetectionStatus();
    }

    selectedZoneChanges(): Observable<any> {
        return this.selectedZoneSubject.asObservable();
    }

    zoneDetectionStatusChanges(): Observable<ZoneDetectionStatus> {
        return this.zoneDetectionStatusSubject.asObservable();
    }

    getPatrolSession(): PatrolSession | null {
        return this.patrol_session;
    }

    getTrackingQueue(): AppLog[] {
        return this.tracking_queue;
    }

    getSelectedSite(): Site {
        return this.selected_site;
    }

    getSelectedZone(): Zone {
        return this.selected_zone;
    }

    getLogin(): Login {
        return this.login;
    }

    getToken(): string {
        return this.token;
    }

    getUser(): any {
        return this.user;
    }

    getAddressVerifiedBy(): AddressVerifiedBy[] {
        return this.address_verifed_by;
    }

    getIDShown(): IDShown[] {
        return this.id_shown;
    }

    getOffenceHow(): OffenceHow[] {
        return this.offence_how;
    }

    getSiteOffence(): SiteOffence[] {
        return this.site_offences;
    }

    getEnviroQue(): EnviroPost[] {
        return this.enviro_que;
    }

    getFPNNumberOfflinePrinter(): any[] {
        return this.fpn_number_offline_printer;
    }

    getOffence(): Offence[] {
        return this.offences;
    }

    getOffenceGroup(): OffenceGroup[] {
        return this.offence_groups;
    }

    getOffenceLocationSuffix(): OffenceLocationSuffix[] {
        return this.offence_location_suffix;
    }

    getEthnicities(): Ethnicity[] {
        return this.ethnicities;
    }

    getWeather(): Weather[] {
        return this.weather;
    }

    getVisibility(): Visibility[] {
        return this.visibility;
    }

    getPOIPrefix(): POIPrefix[] {
        return this.poi_prefix;
    }

    getZones(): Zone[] {
        return this.zones;
    }

    getSites(): any[] {
        return this.sites;
    }

    getOffenceTypes(): any[] {
        return this.offence_types;
    }

    findZoneById(id: number): Zone | undefined {
        return this.zones.find(z => z.id === id);
    }

    findOffenceGroupId(id: number): OffenceGroup | undefined {
        return this.offence_groups.find(z => z.id === id);
    }

    findOffenceById(id: number): Offence | undefined {
        return this.offences.find(z => z.id === id);
    }

    findSiteOffence(offence_id: number): SiteOffence | undefined {
        return this.site_offences.find(z => z.offence_id === offence_id);
    }

    updateEnviroInQue(old_enviro: EnviroPost, new_enviro: EnviroPost)
    {
        let index = this.enviro_que.indexOf(old_enviro);
        if (index < 0 && old_enviro?.local_id) {
            index = this.enviro_que.findIndex(item => item.local_id === old_enviro.local_id);
        }
        if (index < 0 && old_enviro?.enviro_id) {
            index = this.enviro_que.findIndex(item => item.enviro_id === old_enviro.enviro_id);
        }
        if (index > -1) {
            this.enviro_que[index] = new_enviro
        }
        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
    }

    persistEnviroQue(): void {
        this.saveArrayToLocalStorage('enviro_que', this.enviro_que);
    }

    removeEnviroLookUps(): void {

        this.salutations = []; 
        this.builds = []; 
        this.hair_colours = []; 
        this.zones = []; 
        this.offence_how = []; 
        this.offence_location_suffix = []; 
        this.address_verifed_by = []; 
        this.ethnicities = []; 
        this.id_shown = []; 
        this.weather = []; 
        this.visibility = []; 
        this.poi_prefix = []; 
        this.site_offences = []; 
        this.offence_groups = []; 
        this.offences = [];
        this.zones = [];
        this.offence_types = [];

        // now clear everything from Ionic Storage

        this.setSalutations(this.salutations);
        this.setBuilds(this.builds);
        this.setHairColors(this.hair_colours);
        this.setZones(this.zones);
        this.setOffenceHow(this.offence_how);
        this.setOffenceLocationSuffix(this.offence_location_suffix);
        this.setAddressVerifiedBy(this.address_verifed_by);
        this.setEthnicities(this.ethnicities);
        this.setIDShown(this.id_shown);
        this.setWeather(this.weather);
        this.setVisibility(this.visibility);
        this.setPOIPrefix(this.poi_prefix);
        this.setSiteOffences(this.site_offences);
        this.setOffenceGroups(this.offence_groups);
        this.setOffences(this.offences);
        this.setZones(this.zones);
        this.setOffenceType(this.offence_types);

    }

    async removeAllData(): Promise<void> {
        // Clear all private arrays
        this.token = '';
        this.selected_site = null;
        this.selected_zone = null;

        this.ethnicities = [];
        this.sites = [];
        this.enviro_post = new EnviroPost();
        this.notebook_gate = emptyNotebookGate();
        this.offender2_draft = false;
        this.app_log = new AppLog();
        this.patrol_session = null;
        this.login = new Login();
        this.user = new User();
        this.zone_detection_status = this.emptyZoneDetectionStatus();
        

        this.enviro_que = [];
        this.address_verifed_by = [];
        this.offences = [];
        this.offence_groups = [];
        this.id_shown = [];
        this.offence_location_suffix = [];
        this.offence_how = [];
        this.offence_types = [];
        this.salutations = [];
        this.builds = [];
        this.hair_colours = [];
        this.tracking_queue = [];
        this.selectedZoneSubject.next(this.selected_zone);
        this.zoneDetectionStatusSubject.next(this.zone_detection_status);

        this.zones = [];

        await this.clearSessionData();
    }

    async clearSessionData(): Promise<void> {
        localStorage.clear();
        sessionStorage.clear();
        await this._storage?.clear();
    }

    private emptyZoneDetectionStatus(): ZoneDetectionStatus {
        return {
            code: 'idle',
            message: '',
            updated_at: ''
        };
    }

    private removeAppLogZoneId(app_log: any): void {
        if (app_log && Object.prototype.hasOwnProperty.call(app_log, 'zone_id')) {
            delete app_log.zone_id;
        }
    }

    private hydrateSessionFromBrowserStorage(): void {
        this.selected_site = this.readBrowserObject('selected_site') ?? this.selected_site;
        this.selected_zone = this.readBrowserObject('selected_zone') ?? this.selected_zone;
        this.selectedZoneSubject.next(this.selected_zone);
        this.login = this.readBrowserObject('login') ?? this.login;
        this.user = this.readBrowserObject('user') ?? this.user ?? {};
        this.token = this.readBrowserString('token') || this.token || '';
        this.notebook_gate = normaliseNotebookGate(this.readBrowserObject('notebook_gate') ?? this.notebook_gate);
        const offender2Flag = this.readBrowserString('offender2_draft');
        if (offender2Flag === '1' || offender2Flag === '0') {
            this.offender2_draft = offender2Flag === '1';
        }
        this.builds = this.normalizeMachineLookups(this.readBrowserArray('builds') ?? this.builds);
        this.hair_colours = this.normalizeMachineLookups(this.readBrowserArray('hair_colours') ?? this.hair_colours);
        this.car_makes = this.readBrowserArray('car_makes') ?? this.car_makes;
        this.car_models = this.readBrowserArray('car_models') ?? this.car_models;
        this.car_colours = this.readBrowserArray('car_colours') ?? this.car_colours;
        this.ethnicities = this.normalizeMachineLookups(this.readBrowserArray('ethnicities') ?? this.ethnicities);
        this.weather = this.normalizeMachineLookups(this.readBrowserArray('weather') ?? this.weather);
        this.visibility = this.normalizeVisibilityLookups(this.readBrowserArray('visibility') ?? this.visibility);
        this.zones = this.readBrowserArray('zones') ?? this.zones;
        this.sites = this.readBrowserArray('sites') ?? this.sites;
        this.offline_tickets = this.normaliseOfflineTickets(this.readBrowserArray('offline_ticket_templates') ?? this.offline_tickets);
        this.applyStoredLogo(this.readBrowserObject('offline_logo'));
        this.site_offences = this.readBrowserArray('site_offences') ?? this.site_offences;
        this.address_verifed_by = this.normalizeMachineLookups(this.readBrowserArray('address_verifed_by') ?? this.address_verifed_by);
        this.id_shown = this.normalizeMachineLookups(this.readBrowserArray('id_shown') ?? this.id_shown);
    }

    private fpnPayload(data: any): any {
        if (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)) {
            return data.data;
        }

        return data || {};
    }

    private firstLookupArray(...candidates: any[]): any[] {
        for (const candidate of candidates) {
            if (Array.isArray(candidate) && candidate.length > 0) {
                return candidate;
            }
        }

        for (const candidate of candidates) {
            if (Array.isArray(candidate)) {
                return candidate;
            }
        }

        return [];
    }

    private asLookupArray(value: any): any[] {
        return Array.isArray(value) ? value : [];
    }

    private normalizeMachineLookups<T extends Record<string, any>>(items: T[] | null | undefined): T[] {
        return this.asLookupArray(items).map((item) => {
            if (!item || typeof item !== 'object') {
                return item;
            }

            const label = item.textOnMachine || item.name || item.visibility || item.title || '';
            return {
                ...item,
                textOnMachine: item.textOnMachine || label,
                name: item.name || label,
            };
        });
    }

    private normalizeVisibilityLookups<T extends Record<string, any>>(items: T[] | null | undefined): T[] {
        return this.asLookupArray(items).map((item) => {
            if (!item || typeof item !== 'object') {
                return item;
            }

            const label = item.visibility || item.name || item.textOnMachine || '';
            return {
                ...item,
                visibility: item.visibility || label,
                name: item.name || label,
                textOnMachine: item.textOnMachine || label,
            };
        });
    }

    private extractOffencesFromSiteOffences(siteOffences: SiteOffence[]): Offence[] {
        const offences = this.asLookupArray(siteOffences)
            .map((item: any) => item?.offences || item?.offence)
            .filter((offence: Offence) => !!offence?.id);

        return Array.from(new Set(offences.map((offence: Offence) => offence.id)))
            .map((id) => offences.find((offence: Offence) => offence.id === id) as Offence);
    }

    private extractOffenceGroupsFromOffences(offences: Offence[]): OffenceGroup[] {
        const groups = this.asLookupArray(offences)
            .map((offence) => offence?.offenceGroup)
            .filter((group: OffenceGroup) => !!group?.id);

        return Array.from(new Set(groups.map((group: OffenceGroup) => group.id)))
            .map((id) => groups.find((group: OffenceGroup) => group.id === id) as OffenceGroup);
    }

    private readBrowserArray(key: string): any[] | null {
        const value = this.readBrowserObject(key);
        return Array.isArray(value) ? value : null;
    }

    private readBrowserObject(key: string): any {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) {
                return null;
            }

            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    private readBrowserString(key: string): string {
        try {
            return localStorage.getItem(key) ?? '';
        } catch {
            return '';
        }
    }

    private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
            promise.then(
                (value) => {
                    clearTimeout(timer);
                    resolve(value);
                },
                (error) => {
                    clearTimeout(timer);
                    reject(error);
                }
            );
        });
    }
}
