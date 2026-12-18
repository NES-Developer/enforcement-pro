
import { Component, OnInit } from '@angular/core';
import { ApiService } from '../../services/enforcementpro/api.service';
import { AuthService } from '../../services/enforcementpro/auth.service';
import { DataService } from '../../services/enforcementpro/data.service';
import { OffenceGroup } from '../../models/offence-group';
import { Offence } from '../../models/offence';
import { SiteOffence } from '../../models/site-offence';
import { EnviroPost } from '../../models/enviro';
import { AlertController, Platform } from '@ionic/angular';
import { Clipboard } from '@capacitor/clipboard';
import { AppLog } from '../../models/app-log';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingService } from '../../services/loading.service';
// import { App } from '@capacitor/app';
import { User } from '../../models/user';
import { Observable, Subscriber, timeout } from 'rxjs';

import { App as CapacitorApp } from '@capacitor/app';
import { OnDestroy } from '@angular/core';

import { CapacitorConfig } from '@capacitor/cli';
import { BackgroundTaskService } from '../../services/background-task.service';
import { FpnSubmissionService } from '../../services/fpn-submission.service';
import { PatrolService } from '../../services/patrol.service';
import { TrackingService } from '../../services/tracking.service';
import { AiPrefillService } from '../../services/ai-prefill.service';
import { ThermalPrinterService } from '../../services/thermal-printer.service';
import { QueueSyncService } from '../../services/queue-sync.service';
import { enviroStepperStep, findFirstMissingFpnField, findFirstMissingNotebookField, hasInProgressFpnDraft } from '../../helpers/fpn-core-validation';
import { applyWalkOffProofs, isWalkOff } from '../../helpers/walk-off';
import {
    canIssueFpn,
    canOfferOffender2,
    canStartFreshFpn,
    freshFpnBlockMessage,
    issuedIdentity,
    OffenderPlace,
    placeFromEnviro,
    sameIssuedTicket,
} from '../../helpers/notebook-gate';


@Component({
    selector: 'app-enviro',
    templateUrl: './enviro.page.html',
    styleUrls: ['./enviro.page.scss'],
  })
  export class EnviroPage implements OnInit, OnDestroy {

    selected_site: any = null;

     
    appStateListener: any;

    app_log: AppLog;
    map: any;
    currentStep: number = 1;
    readonly stepTitles = [
        '',
        'Site offence',
        'Offender',
        'Validation',
        'Offence',
        'Location',
        'Evidence',
        'Confirm',
        'Notebook',
    ];
    enviro_post: EnviroPost;
    fpn: any;
    baseUrl: string = 'https://app.enforcementpro.co.uk/';
    id: any;
    isSubmitting: boolean = false;

    user: User;
    private refreshTimer: any = null;
    private pingTimer: any = null;

    constructor(
        private auth: AuthService,
        private data: DataService,
        private api: ApiService,
        private alertController: AlertController,
        private route2: ActivatedRoute,
        private router: Router,
        private loading:LoadingService,
        private platform: Platform,
        private backgroundTasks: BackgroundTaskService,
        private fpnSubmission: FpnSubmissionService,
        private patrol: PatrolService,
        private tracking: TrackingService,
        private printer: ThermalPrinterService,
        private queueSync: QueueSyncService,
        private aiPrefill: AiPrefillService


    ) {
        this.user = new User();
        this.app_log = new AppLog();
        this.enviro_post = new EnviroPost();

        this.platform.ready().then(() => {
            this.blockBackButton();
            // this.listenToAppResume();

        });

        this.loadData();


        this.route2.queryParams.subscribe(params => {
            this.applyResumeStep(parseInt(params['currentStep'], 10));
        });
            


    }

    async ngOnInit() {
        this.loading.showLoading();

        await this.data.init();
        this.loadData();
        this.applyResumeStep(parseInt(this.route2.snapshot.queryParamMap.get('currentStep') || '', 10));

        if (!this.patrol.canUseFpnTools()) {
            this.loading.hideLoading();
            this.presentAlert('Patrol Required', 'Start patrol from the dashboard before using FPN tools.');
            this.router.navigate(['/dashboard']);
            return;
        }

        if (this.blockFreshFpn()) {
            this.loading.hideLoading();
            return;
        }
    
        this.init();

        this.loading.hideLoading();

    }

    ngOnDestroy(): void {
        if (this.refreshTimer) {
            this.backgroundTasks.clearTimer(this.refreshTimer);
            this.refreshTimer = null;
        }
        if (this.pingTimer) {
            this.backgroundTasks.clearTimer(this.pingTimer);
            this.pingTimer = null;
        }
    }

    init() {
        this.tracking.syncTrackingState().catch(() => undefined);

        this.refreshTimer = this.backgroundTasks.setTimeout(() => {
            this.refresh();
        }, 5000);

        this.pingTimer = this.backgroundTasks.setInterval(() => {
            this.ping();
        }, 30000); // 30 seconds in milliseconds
    }

    blockBackButton() {
        this.backgroundTasks.registerSubscription(
            this.platform.backButton.subscribeWithPriority(9999, () => {
                if (this.currentStep > 1) {
                    this.previousStep();
                    return;
                }
                void this.confirmLeave();
            })
        );
    }

    navigate(route: string){
        this.router.navigate([route]);
    }

    route(route: string) {
        this.router.navigate([route], { queryParams: { currentStep: this.currentStep } });
    }

    loadData(notifyOnError = true) {
        this.selected_site = this.data.getSelectedSite();
        this.enviro_post = this.data.getEnviroPost();
        this.user = this.data.getUser();
        this.assignOfficerId();
        this.app_log = this.data.getAppLog() || new AppLog();
       
        if (!this.data.checkFPNData()){
            this.getFPNData(notifyOnError);
        } 
    }

    getFPNData(notifyOnError = true): void {
        
        this.api.getFPNData(this.selected_site.id).subscribe({
            next: (data) => {
                this.data.applyFPNData(data);
            },
            error: (error) => {
                if (!notifyOnError) {
                    return;
                }

                if (error.status == 500)
                {
                    this.presentAlert('Server Error', 'Please contact support');
                } 
                else if (error.status == 401) {
                    this.presentAlert('Auth Failed', 'Please login again.');
                } 
                else if (error.status == 0)
                {
                    this.presentAlert('Network Error', 'No internet connection. Please place in que, find better reception and try again.');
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

    get isWalkOffCase(): boolean {
        return isWalkOff(this.data.getEnviroPost() || this.enviro_post);
    }

    get shownTotal(): number {
        return this.isWalkOffCase ? 7 : 8;
    }

    get shownStep(): number {
        if (this.isWalkOffCase && this.currentStep > 3) {
            return this.currentStep - 1;
        }
        return this.currentStep;
    }

    get stepTitle(): string {
        return this.stepTitles[this.currentStep] ?? '';
    }

    get stepProgress(): number {
        return ((this.shownStep - 1) / (this.shownTotal - 1)) * 100;
    }

    get nextStepTitle(): string {
        return this.stepTitles[this.peekStep(1)] ?? '';
    }

    get showOffender2(): boolean {
        return this.currentStep > 6 && canOfferOffender2(this.data.getNotebookGate(), this.data.isOffender2Draft());
    }

    get isOffender2Draft(): boolean {
        return this.data.isOffender2Draft();
    }

    extractOffenceGroups(offences: Offence[]): OffenceGroup[] {
        const groups = offences.map(offence => offence.offenceGroup);
        return Array.from(new Set(groups.map(group => group.id)))
          .map(id => groups.find(group => group.id === id) as OffenceGroup);
    }
    
    validationOptions() {
        return { requireZone: this.data.getZones().length > 0 };
    }

    firstMissingField() {
        this.enviro_post = this.data.getEnviroPost() || this.enviro_post;
        return findFirstMissingFpnField(this.enviro_post, this.validationOptions());
    }

    validator(): boolean {
        const gap = this.firstMissingField();
        if (gap && gap.stepperStep <= this.currentStep) {
            this.presentAlert('Wait!', gap.message);
            return false;
        }
        return true;
    }

    submitValidator(): boolean {
        const gap = this.firstMissingField();
        if (gap) {
            this.presentAlert('Wait!', gap.message);
            this.currentStep = gap.stepperStep;
            return false;
        }

        this.assignOfficerId();
        return true;
    }

    coreFpnValidator(): boolean {
        return this.submitValidator();
    }

    private applyResumeStep(parsed: number): void {
        const needed = enviroStepperStep(this.data.getEnviroPost() || this.enviro_post, this.validationOptions());
        if (Number.isFinite(parsed) && parsed > 1) {
            this.currentStep = Math.min(parsed, needed);
        } else {
            this.currentStep = needed;
        }
        if (this.currentStep === 3 && this.isWalkOffCase) {
            this.stampWalkOffProofs();
            this.currentStep = 4;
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

    private placeGate: { continueBlocker(): string } | null = null;

    registerPlaceGate(gate: { continueBlocker(): string } | null): void {
        this.placeGate = gate;
    }

    nextStep() {
        if (this.currentStep === 5 && this.placeGate) {
            const message = this.placeGate.continueBlocker();
            if (message) {
                this.presentAlert('Wait!', message);
                return;
            }
        }

        const checker = this.validator();
        if (checker && this.currentStep < 8) {
            this.currentStep = this.adjacentStep(1);
        }
    } 

    previousStep() {
        if (this.currentStep > 1) {
            this.currentStep = this.adjacentStep(-1);
        }
    }

    private peekStep(direction: 1 | -1): number {
        let step = this.currentStep + direction;
        if (step === 3 && this.isWalkOffCase) {
            step += direction;
        }
        return step;
    }

    private adjacentStep(direction: 1 | -1): number {
        const step = this.peekStep(direction);
        if (this.isWalkOffCase && (this.currentStep === 3 || step === 4 || step === 2)) {
            this.stampWalkOffProofs();
        }
        return step;
    }

    private stampWalkOffProofs(): void {
        const enviro = this.data.getEnviroPost() || this.enviro_post;
        if (!enviro) {
            return;
        }
        this.enviro_post = enviro;
        applyWalkOffProofs(enviro, this.data.getAddressVerifiedBy(), this.data.getIDShown());
        this.data.setEnviroPost(enviro);
    }

    assignOfficerId() 
    {
        if (this.enviro_post.officer_id == 0) {
            if (this.user && this.user.id > 0) {
                this.app_log.user_id = this.user.id.toString();
                this.enviro_post.officer_id = this.user.id;
            } else {
                this.user = this.data.getUser();
                if (this.user?.id > 0) {
                    this.app_log.user_id = this.user.id.toString();
                    this.enviro_post.officer_id = this.user.id;
                }
            }
            this.data.setAppLog(this.app_log);
            this.data.setEnviroPost(this.enviro_post);
        }
    }

    submitForm() {
        void this.issueFpn(false);
    }

    issueOffender2() {
        void this.issueFpn(true);
    }

    private async issueFpn(thenOffender2: boolean): Promise<void> {
        if (this.isSubmitting) {
            return;
        }

        this.enviro_post = this.data.getEnviroPost() || this.enviro_post;

        if (thenOffender2 && !canOfferOffender2(this.data.getNotebookGate(), this.data.isOffender2Draft())) {
            const message = this.data.isOffender2Draft()
                ? 'This is already the second offender. Complete the notebook entry before another FPN.'
                : (freshFpnBlockMessage(this.data.getNotebookGate()) || 'Complete the outstanding notebook entry before issuing another FPN.');
            this.presentAlert('Notebook required', message);
            return;
        }

        if (!this.guardNewIssue() || !this.submitValidator()) {
            return;
        }

        if (isWalkOff(this.enviro_post)) {
            this.stampWalkOffProofs();
        }

        const source = this.enviro_post;
        const place = placeFromEnviro(source);
        const walkOff = isWalkOff(source);
        const notebookComplete = !findFirstMissingNotebookField(source);
        const wasOffender2 = this.data.isOffender2Draft();

        this.isSubmitting = true;
        this.loading.showLoading();
        this.assignOfficerId();

        try {
            const result = await this.fpnSubmission.submit(source);
            this.loading.hideLoading();
            this.isSubmitting = false;

            if (result.status === 'posted') {
                this.fpn = result.response?.data || result.response;

                if (this.fpn?.fpn_number) {
                    Clipboard.write({
                        string: this.fpn.fpn_number
                    });
                }

                if (!walkOff) {
                    await this.printPostedTicket(this.fpn || result.response);
                }
                this.data.noteFpnIssued(source, result.response, wasOffender2);
                this.settleAi(source, result.response, notebookComplete);

                if (thenOffender2) {
                    this.beginOffender2(place);
                    return;
                }

                await this.presentIssueFollowUp(result.message, result.status, source, result.response, place, notebookComplete, wasOffender2, walkOff);
                return;
            }

            if (result.status === 'queued') {
                this.queueSync.start();
                this.data.noteFpnIssued(source, result.response, wasOffender2);
                this.settleAi(source, result.response, notebookComplete);

                if (thenOffender2) {
                    this.beginOffender2(place);
                    return;
                }

                await this.presentIssueFollowUp(result.message, result.status, source, result.response, place, notebookComplete, wasOffender2, walkOff);
                return;
            }

            this.presentAlert(result.status === 'blocked' ? 'Patrol Required' : 'Error', result.message);
        } catch (error: any) {
            this.loading.hideLoading();
            this.isSubmitting = false;
            this.presentAlert('Error', error?.message || 'Unable to submit FPN.');
        }
    }

    refresh() {
        this.loadData(false);
    }

    async presentAlert(header: string, message: string) {
        const alert = await this.alertController.create({
            header: header,
            message: message,
            buttons: ['Okay'],
        });
        await alert.present();
    }

    async confirmLeave(): Promise<void> {
        const alert = await this.alertController.create({
            header: 'Leave FPN?',
            message: 'Keep this draft for later, or discard it?',
            buttons: [
                { text: 'Stay', role: 'cancel' },
                {
                    text: 'Keep draft',
                    handler: () => {
                        this.router.navigate(['/dashboard']);
                    },
                },
                {
                    text: 'Discard',
                    role: 'destructive',
                    handler: () => {
                        this.cancel();
                    },
                },
            ],
        });
        await alert.present();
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

    cancel(destination: string = '/dashboard') {
        this.resetDraft();
        this.router.navigate([destination]);
    }

    private resetDraft(): void {
        this.currentStep = 1;
        this.enviro_post = new EnviroPost();
        this.data.setEnviroPost(this.enviro_post);
        this.data.setOffender2Draft(false);
    }

    private blockFreshFpn(): boolean {
        const draft = this.data.getEnviroPost() || this.enviro_post;
        const continuing = hasInProgressFpnDraft(draft) || this.data.isOffender2Draft();
        if (continuing || canStartFreshFpn(this.data.getNotebookGate())) {
            return false;
        }

        this.presentAlert(
            'Notebook required',
            freshFpnBlockMessage(this.data.getNotebookGate()) || 'Complete the outstanding notebook entry before issuing another FPN.'
        );
        this.router.navigate(['/dashboard']);
        return true;
    }

    private guardNewIssue(): boolean {
        const allowed = canIssueFpn(this.data.getNotebookGate(), {
            isOffender2Draft: this.data.isOffender2Draft(),
            alreadyIssued: this.alreadyIssued(),
        });
        if (allowed) {
            return true;
        }

        this.presentAlert(
            'Notebook required',
            freshFpnBlockMessage(this.data.getNotebookGate()) || 'Complete the outstanding notebook entry before issuing another FPN.'
        );
        return false;
    }

    private alreadyIssued(): boolean {
        const current = {
            enviroId: this.enviro_post.enviro_id,
            fpnNumber: this.enviro_post.fpn_number,
            localId: this.enviro_post.local_id,
        };
        if (this.data.getNotebookGate().outstanding.some((item) => sameIssuedTicket(item, current))) {
            return true;
        }

        if (!this.enviro_post.local_id) {
            return false;
        }

        return this.data.getEnviroQue().some((item) => item.local_id === this.enviro_post.local_id);
    }

    private beginOffender2(place: OffenderPlace): void {
        this.enviro_post = this.data.beginOffender2Draft(place);
        this.currentStep = 1;
        this.presentAlert(
            'Offender 2',
            'Zone and offence location are copied from the previous FPN. Print this ticket before completing the notebook entries.'
        );
    }

    private async presentIssueFollowUp(
        message: string,
        status: string,
        source: EnviroPost,
        response: any,
        place: OffenderPlace,
        notebookComplete: boolean,
        wasOffender2: boolean,
        walkOff = false,
    ): Promise<void> {
        const queued = status === 'queued';
        const match = issuedIdentity(source, response);
        const stillOutstanding = this.data.getNotebookGate().outstanding.length > 0;
        const buttons: Array<{ text: string; handler: () => void }> = [];

        if (!notebookComplete) {
            buttons.push({
                text: 'Notebook',
                handler: () => {
                    this.resetDraft();
                    this.openIssuedNotebook(match);
                },
            });
        }

        if (!wasOffender2 && !walkOff) {
            buttons.push({
                text: 'Offender 2',
                handler: () => this.beginOffender2(place),
            });
        }

        buttons.push({
            text: notebookComplete && !stillOutstanding ? 'Okay' : 'Later',
            handler: () => this.cancel(queued ? '/queue' : '/dashboard'),
        });

        let followUp = message;
        if (!notebookComplete && (wasOffender2 || walkOff)) {
            followUp = `${message} Complete the notebook entries before another FPN.`;
        } else if (!notebookComplete) {
            followUp = queued
                ? `${message} The FPN is in the queue. Choose Print offline there for a device copy. Complete the notebook entry before the next FPN, or issue Offender 2 for this incident.`
                : `${message} You can print now. Complete the notebook entry before the next FPN, or issue Offender 2 for this incident.`;
        } else if (stillOutstanding) {
            followUp = `${message} Complete the outstanding notebook entry before another FPN.`;
        }

        if (queued && !walkOff && notebookComplete) {
            followUp = `${followUp} Choose Print offline in the queue for a device copy.`;
        }

        const alert = await this.alertController.create({
            header: status === 'posted' ? 'Success' : 'Queued',
            message: followUp,
            backdropDismiss: false,
            buttons,
        });
        await alert.present();
    }

    private settleAi(source: EnviroPost, response: any, notebookComplete: boolean): void {
        const match = issuedIdentity(source, response);
        this.aiPrefill.linkIssued(source.case_key, match);
        if (notebookComplete) {
            this.aiPrefill.forget({ ...match, caseKey: source.case_key });
        }
    }

    private openIssuedNotebook(match: { enviroId: number; fpnNumber: string; localId: string }): void {
        if (match.enviroId > 0) {
            this.router.navigate(['/notebook', match.enviroId], {
                queryParams: { fpn_number: match.fpnNumber, local_id: match.localId },
            });
            return;
        }

        if (match.localId) {
            this.router.navigate(['/notebook', 0], {
                queryParams: { fpn_number: match.fpnNumber, local_id: match.localId },
            });
            return;
        }

        this.router.navigate(['/dashboard']);
    }

    private getCurrentPosition(): any {
        return new Observable((observer: Subscriber<any>) => {
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition((position: any) => {
            observer.next({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
            });
            observer.complete();
            });
        } else {
            observer.error();
        }
        });
    }

    ping() {
        this.tracking.pingNow().catch(() => undefined);
    }

    private async printPostedTicket(payload: any): Promise<void> {
        this.applyPostedTicketIdentity(payload);

        const ticketUrl = this.resolveServerTicketUrl(payload);
        if (!ticketUrl) {
            this.presentAlert('Print', 'The office ticket is not ready to print.');
            return;
        }

        try {
            await this.printer.printImage(ticketUrl);
        } catch (error: any) {
            this.presentAlert('Print Error', error?.message || 'The office ticket could not be printed.');
        }
    }

    private applyPostedTicketIdentity(payload: any): void {
        const number = String(payload?.fpn_number || payload?.data?.fpn_number || '').trim();
        if (!number) {
            return;
        }

        this.enviro_post.fpn_number = number;
        const barcode = String(payload?.barcode || payload?.data?.barcode || '').trim();
        this.enviro_post.barcode = barcode || this.enviro_post.barcode || number;
    }

    private resolveServerTicketUrl(payload: any): string | null {
        const ticket = payload?.ticket || payload?.ticket_image || payload?.print_ticket || payload?.data?.ticket;
        if (typeof ticket !== 'string' || !ticket.trim()) {
            return null;
        }

        if (ticket.startsWith('http://') || ticket.startsWith('https://')) {
            return ticket;
        }

        const path = ticket.includes('/') ? ticket.replace(/^\//, '') : `uploads/tickets/${ticket}`;
        return `${this.baseUrl}${path}`;
    }

    saveFPN() {
        if (this.isSubmitting) {
            return;
        }

        this.enviro_post = this.data.getEnviroPost() || this.enviro_post;
        if (!this.guardNewIssue()) {
            return;
        }

        let checker = this.coreFpnValidator();

        if (checker) {
            this.isSubmitting = true;
            this.loading.showLoading();
            let queue = this.data.getEnviroQue();

            if (queue.length < 25) {
                const source = this.enviro_post;
                const wasOffender2 = this.data.isOffender2Draft();
                const notebookComplete = !findFirstMissingNotebookField(source);
                this.assignOfficerId();

                this.fpnSubmission.queueForLater(source)
                    .then((result) => {
                        this.loading.hideLoading();
                        this.isSubmitting = false;

                        if (result.status === 'queued') {
                            this.data.noteFpnIssued(source, null, wasOffender2);
                            this.settleAi(source, null, notebookComplete);
                            const extra = notebookComplete ? '' : ' Complete the notebook entry before the next FPN.';
                            this.presentAlert('FPN Saved', `FPN saved. It is in the queue. Choose Print offline there for a device copy.${extra}`);
                            this.cancel('/queue');
                            return;
                        }

                        this.presentAlert(result.status === 'blocked' ? 'Patrol Required' : 'Error', result.message);
                    })
                    .catch((error: any) => {
                        this.loading.hideLoading();
                        this.isSubmitting = false;
                        this.presentAlert('Error', error?.message || 'Unable to save FPN.');
                    });

            } else {
                this.loading.hideLoading();
                this.isSubmitting = false;
                this.presentAlert('Error', 'Queue has exceeded 25, please submit. Submit some FPNs on queue to increase space.')
            }
        }
    }

    



}
