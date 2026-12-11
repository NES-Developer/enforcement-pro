import { Component, OnDestroy, OnInit } from '@angular/core';
import { Build } from '../../models/build';
import { EnviroPost } from '../../models/enviro';
import { HairColour } from '../../models/hair_colour';
import { DataService } from '../../services/enforcementpro/data.service';
import { AlertController } from '@ionic/angular';
import { ApiService } from '../../services/enforcementpro/api.service';
import { AuthService } from '../../services/enforcementpro/auth.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Clipboard } from '@capacitor/clipboard';
import { AppLog } from '../../models/app-log';
import { NotebookEntry } from '../../models/notebook-entry';
import { Weather } from '../../models/weather';
import { Visibility } from '../../models/visibility';
import { Offence } from '../../models/offence';
import { OffenceGroup } from '../../models/offence-group';
import { SiteOffence } from '../../models/site-offence';
import { Ethnicity } from '../../models/ethnicity';
import { LoadingService } from '../../services/loading.service';
import { User } from 'src/app/models/user';
import { CapacitorConfig } from '@capacitor/cli';
import { BackgroundTaskService } from '../../services/background-task.service';
import { TrackingService } from '../../services/tracking.service';
import { FpnSubmissionService } from '../../services/fpn-submission.service';
import { ThermalPrinterService } from '../../services/thermal-printer.service';
import { OfflineTicketService } from '../../services/offline-ticket.service';
import { QueueSyncService } from '../../services/queue-sync.service';
import { findFirstMissingFpnField, findFirstMissingNotebookField, metresValue } from '../../helpers/fpn-core-validation';
import { isWalkOff, personLabel as walkOffPersonLabel } from '../../helpers/walk-off';
import { AiPrefillService } from '../../services/ai-prefill.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-notebook',
  templateUrl: './notebook.page.html',
  styleUrls: ['./notebook.page.scss'],
})

export class NotebookPage implements OnInit, OnDestroy {
    
    fpn_number: string = "";
    localId: string = "";

    id: any;
    isSubmitting: boolean = false;
    currentStep: number = 1;
    enviro_post: EnviroPost;
    notebook_entries: NotebookEntry; 
    app_log: AppLog;
    user: User;

    baseUrl: string = 'https://app.enforcementpro.co.uk/';
    private aiSub?: Subscription;
    private refreshTimer: any = null;
    private pingTimer: any = null;

    get ethnicities(): Ethnicity[] {
        return this.data.getEthnicities() || [];
    }

    get weather(): Weather[] {
        return this.data.getWeather() || [];
    }

    get visibility(): Visibility[] {
        return this.data.getVisibility() || [];
    }

    get builds(): Build[] {
        return this.data.getBuilds() || [];
    }

    get hair_colours(): HairColour[] {
        return this.data.getHairColours() || [];
    }

    get isWalkOff(): boolean {
        return isWalkOff(this.enviro_post);
    }

    get personLabel(): string {
        return walkOffPersonLabel(this.enviro_post);
    }

    constructor(
        private auth: AuthService,
        private data: DataService,
        private api: ApiService,
        private alertController: AlertController,
        private route2: ActivatedRoute,
        private router: Router,
        private loading: LoadingService,
        private backgroundTasks: BackgroundTaskService,
        private tracking: TrackingService,
        private fpnSubmission: FpnSubmissionService,
        private printer: ThermalPrinterService,
        private offlineTicket: OfflineTicketService,
        private queueSync: QueueSyncService,
        private aiPrefill: AiPrefillService,
    ) 
    {

        this.user = new User();
        this.enviro_post = new EnviroPost();
        this.enviro_post.notebook_entries = new NotebookEntry();
        this.notebook_entries = new NotebookEntry();
        this.app_log = new AppLog();

        this.loadData();

        this.id = this.route2.snapshot.paramMap.get('id');
        this.localId = this.route2.snapshot.queryParamMap.get('local_id') || '';
        this.fpn_number = this.route2.snapshot.queryParamMap.get('fpn_number') || '';

        if (this.id == 0)
        {
            if (!this.localId && (this.enviro_post.notebook_entries !== undefined || this.enviro_post.notebook_entries !== null)) 
            {
                this.notebook_entries = this.enviro_post.notebook_entries;
            }

            this.route2.queryParams.subscribe(params => {
                this.currentStep = parseInt(params['currentStep']) ?? 1; // Fallback to 1 if null or undefined
            });

        } else
        {
            this.route2.queryParams.subscribe(params => {
                this.fpn_number = params['fpn_number']; // Fallback to null if not present
            });
        }
        
     }

    async ngOnInit() {
        await this.data.init();
        this.loadQueuedNotebook();
        this.applyStoredAi();
        this.aiSub = this.aiPrefill.changes$.subscribe(() => this.applyStoredAi());
        this.init();
    
    }

    ngOnDestroy(): void {
        this.aiSub?.unsubscribe();
        if (this.refreshTimer) {
            this.backgroundTasks.clearTimer(this.refreshTimer);
            this.refreshTimer = null;
        }
        if (this.pingTimer) {
            this.backgroundTasks.clearTimer(this.pingTimer);
            this.pingTimer = null;
        }
    }

    private loadQueuedNotebook(): void {
        const queued = this.queuedFpn();
        if (!queued) {
            return;
        }

        this.enviro_post = queued;
        this.fpn_number = this.fpn_number || queued.fpn_number || '';
        if (!(Number(this.id) > 0) && queued.enviro_id > 0) {
            this.id = queued.enviro_id;
        }
        if (queued.notebook_entries) {
            this.notebook_entries = queued.notebook_entries;
        }
    }

    private queuedFpn(): EnviroPost | undefined {
        if (!this.localId) {
            return undefined;
        }

        return this.data.getEnviroQue().find((item) => item.local_id === this.localId);
    }

    ping() {
        this.tracking.pingNow().catch(() => undefined);
    }

    init()
    {
        this.refreshTimer = this.backgroundTasks.setInterval(() => {
            this.refresh();
        }, 5000);

        this.pingTimer = this.backgroundTasks.setInterval(() => {
            this.ping();
        }, 30000);
    }

    loadData(notifyOnError = true) {
        this.app_log = this.data.getAppLog() || new AppLog();
        this.user = this.data.getUser();
        if (!this.localId) {
            this.enviro_post = this.data.getEnviroPost();
        }

        if (!this.data.checkFPNData()){
            this.getFPNData(notifyOnError);
        }
    }

    validator(): boolean {
        const gap = findFirstMissingNotebookField({ notebook_entries: this.notebook_entries } as EnviroPost);
        if (gap) {
            this.presentAlert('Wait!', gap.message);
            return false;
        }
        return true;
    }

    onMetres(event: any, field: 'distance_from_offender' | 'nearest_bin' | 'height_in_feet' | 'height_in_inch'): void {
        const next = metresValue(event?.detail?.value);
        this.notebook_entries[field] = next;
        if (event?.target && event.target.value !== next) {
            event.target.value = next;
        }
        this.saveEnviroData();
    }

    route(route: string) {
        if (this.id == 0 && !this.localId)
        {
            this.enviro_post = new EnviroPost();
            this.data.setEnviroPost(this.enviro_post);
        }

        if (route == "/queue")
        {
            this.router.navigate([route], { queryParams: { currentStep: this.currentStep } });
        } 
        else
        {
            this.router.navigate([route]);
        }
    }

    saveEnviroData() {
        if (this.localId && !(Number(this.id) > 0)) {
            this.data.saveQueuedNotebook(this.localId, this.notebook_entries);
            return;
        }

        if (this.id == 0) 
        {
            if (this.enviro_post.notebook_entries.hair !== 0 && this.enviro_post.notebook_entries.did !== ''  && this.enviro_post.notebook_entries.were !== '' && this.enviro_post.notebook_entries.is_fpn_advised !== '' && this.enviro_post.notebook_entries.is_fpn_handed !== '')
            {
                this.enviro_post.notebook_entries = this.notebook_entries;
                this.data.setEnviroPost(this.enviro_post);
            }
        }
    }

    async printImageFromUrl(imageUrl: string) {
        try {
            await this.printer.printImage(imageUrl);
            console.log("Printing completed successfully");
        } catch (error: any) {
            console.error("Complete Print Error:", error);
            this.presentAlert('Print Error', error?.message || 'Unable to print ticket.');
        }
    }

    submitFpn(print: boolean) {
        if (this.isSubmitting) {
            return;
        }

        let checker = this.validator();

        if (checker) {
            const queued = this.queuedFpn();
            const source = queued || this.enviro_post;
            if (!source) {
                this.presentAlert('Error', 'That queued FPN could not be found.');
                return;
            }

            source.notebook_entries = this.notebook_entries;
            if (queued) {
                this.data.saveQueuedNotebook(this.localId, this.notebook_entries, false);
            }
            this.enviro_post = source;

            const gap = findFirstMissingFpnField(source, {
                requireZone: this.data.getZones().length > 0,
            });
            if (gap && !(Number(source.enviro_id) > 0)) {
                this.presentAlert('Wait!', gap.message);
                return;
            }

            if (Number(source.enviro_id) > 0 || Number(this.id) > 0) {
                this.id = source.enviro_id || this.id;
                this.submitForm();
                return;
            }

            this.isSubmitting = true;
            this.loading.showLoading();

            this.fpnSubmission.submit(source)
                .then((result) => {
                    this.loading.hideLoading();
                    this.isSubmitting = false;

                    if (result.status === 'posted') {
                        let fpn = result.response?.data || result.response || {};

                        if (fpn?.fpn_number) {
                            Clipboard.write({
                                string: fpn.fpn_number
                            });
                        }

                        if (print == true && fpn.ticket)
                        {
                            let ticket_image = this.baseUrl + fpn.ticket;
                            this.printImageFromUrl(ticket_image);
                        }

                        this.data.spliceEnviroQue(this.enviro_post);
                        this.data.satisfyOutstandingNotebook({
                            enviroId: Number(fpn?.id) || this.enviro_post.enviro_id,
                            fpnNumber: fpn?.fpn_number || this.enviro_post.fpn_number,
                            localId: this.enviro_post.local_id,
                        });
                        this.forgetAi();
                        this.clearSubmittedDraft(source);
                        this.presentAlert('Success', 'Successfully posted FPN. FPN Number: ' + (fpn.fpn_number || source.fpn_number || '') + '. FPN number has been copied to your clipboard.');

                        this.route('/dashboard');
                        return;
                    }

                    if (result.status === 'queued') {
                        if (print && !result.message.includes('already uploading')) {
                            this.offlineTicket.printFor(this.enviro_post).catch(() => undefined);
                        }
                        this.queueSync.start();
                        this.presentAlert('Queued', result.message);
                        this.route('/queue');
                        return;
                    }

                    this.presentAlert(result.status === 'blocked' ? 'Patrol Required' : 'Error', result.message);
                })
                .catch((error: any) => {
                    this.loading.hideLoading();
                    this.isSubmitting = false;
                    this.presentAlert('Error', error?.message || 'Unable to submit FPN.');
                });
        }
    }

    // Helper function to convert Blob to Base64 string
    private blobToBase64(blob: Blob): Promise<string> {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64String = reader.result as string;
            // Remove the data:image/png;base64, prefix if the plugin requires raw base64
            resolve(base64String.split(',')[1]); 
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
    }

    submitForm () {
        if (this.isSubmitting) {
            return;
        }

        if (this.localId && !(Number(this.id) > 0)) {
            this.saveQueuedNotebook();
            return;
        }

        let checker = this.validator();

        if (checker)
        {
            this.isSubmitting = true;
            this.loading.showLoading();

            this.notebook_entries.enviro_id = this.id;
            this.api.postNoteBook(this.notebook_entries).subscribe({
                next: (response) => {
                    this.loading.showLoading();

                    // Handle the response here
                    if(response.success === false) 
                    {
                        let message = response.message + " (Please Edit)";
                        this.isSubmitting = false;
                        this.presentAlert('Error', message);
                    } else {
                        this.isSubmitting = false;
                        this.loading.hideLoading();
                        this.data.satisfyOutstandingNotebook({
                            enviroId: Number(this.id) || 0,
                            fpnNumber: this.fpn_number,
                            localId: this.localId,
                        });
                        this.forgetAi();
                        this.presentAlert('Success', 'Notebook entry captured');
                        this.route('/dashboard');
                        
                    }
                }, error: (error) => {

                    this.isSubmitting = false;
                    this.loading.hideLoading();

                    if (error.status == 500)
                    {
                        this.presentAlert('Server Error', 'Please place in que and report error.');
                    } 
                    else if (error.status == 401) {
                        this.presentAlert('Auth Failed', 'Please login again.');
                    } 
                    else if (error.status == 0)
                    {
                        
                        this.presentAlert('Network Error', 'No internet connection. Please find better reception and try again.');

                    } 
                    else 
                    {
                        this.presentAlert('Error', error.message);
                    }   
                }
            });
        }
    }

    private clearSubmittedDraft(source: EnviroPost): void {
        const current = this.data.getEnviroPost();
        if (!current?.local_id || current.local_id === source.local_id) {
            this.data.setEnviroPost(new EnviroPost());
        }
    }

    private applyStoredAi(): void {
        this.aiPrefill.applyToNotebook(this.notebook_entries, {
            caseKey: this.enviro_post?.case_key || '',
            localId: this.localId,
            enviroId: Number(this.id) || 0,
            fpnNumber: this.fpn_number,
        });
    }

    private forgetAi(): void {
        this.aiPrefill.forget({
            caseKey: this.enviro_post?.case_key || '',
            localId: this.localId || this.enviro_post?.local_id || '',
            enviroId: Number(this.id) || this.enviro_post?.enviro_id || 0,
            fpnNumber: this.fpn_number || this.enviro_post?.fpn_number || '',
        });
    }

    private saveQueuedNotebook(): void {
        if (!this.validator()) {
            return;
        }

        const saved = this.data.saveQueuedNotebook(this.localId, this.notebook_entries, true);
        if (!saved) {
            this.presentAlert('Error', 'That queued FPN could not be found.');
            return;
        }
        this.forgetAi();

        this.presentAlert('Success', 'Notebook entry captured');
        this.router.navigate(['/dashboard']);
    }

    async presentAlert(header: string, message: string) {
        let button_title: string = 'Ok';
        if (header == "Success") {
            button_title = "Finish"
        }
        const alert = await this.alertController.create({
            header: header,
            message: message,
            
        });
        await alert.present();
    }

    refresh() {
        this.loadData(false);
    }

    getFPNData(notifyOnError = true): void {
        let site: any = this.data.getSelectedSite();
        let site_id: number = site.id;
        this.api.getFPNData(site_id).subscribe({
            next: (data) => {
                this.data.applyFPNData(data);
            },
            error: (error) => {
                if (!notifyOnError) {
                    return;
                }

                if (error.status == 500)
                {
                    this.presentAlert('Server Error', 'Please report error.');
                } 
                else if (error.status == 0)
                {
                    this.presentAlert('Network Error', 'No internet connection. Please find better reception and try again.');
                } 
                else 
                {
                    this.presentAlert('Error', error.message);
                }             
            }
        });
    }

    extractOffence(site_offences: SiteOffence[]): Offence[] {
        const groups = site_offences.map(site_offence => site_offence.offences);
        return Array.from(new Set(groups.map(group => group.id)))
          .map(id => groups.find(group => group.id === id) as Offence);
    }

    extractOffenceGroups(offences: Offence[]): OffenceGroup[] {
        const groups = offences.map(offence => offence.offenceGroup);
        return Array.from(new Set(groups.map(group => group.id)))
          .map(id => groups.find(group => group.id === id) as OffenceGroup);
    }

}
