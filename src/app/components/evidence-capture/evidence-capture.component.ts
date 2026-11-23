import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { compressDataUrl, estimateDataUrlBytes } from '../../helpers/image-compress';
import { PhotoLabel } from '../../helpers/ai-prefill';
import { EnviroPost } from '../../models/enviro';
import { AiPrefillService } from '../../services/ai-prefill.service';
import { DataService } from '../../services/enforcementpro/data.service';

@Component({
  selector: 'app-evidence-capture',
  templateUrl: './evidence-capture.component.html',
  styleUrls: ['./evidence-capture.component.scss'],
})
export class EvidenceCaptureComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() compact = false;
  @Input() maxPhotos = 5;
  @Output() photosChanged = new EventEmitter<number>();

  @ViewChild('video') video!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;

  readonly width = 640;
  readonly height = 480;

  enviro_post: EnviroPost = new EnviroPost();
  error = '';
  private mediaStream: MediaStream | null = null;
  private aiSub?: Subscription;

  constructor(
    private data: DataService,
    private ai: AiPrefillService,
    private changeDetector: ChangeDetectorRef,
    private alertController: AlertController
  ) {}

  ngOnInit(): void {
    this.reload();
    this.aiSub = this.ai.changes$.subscribe(() => this.changeDetector.detectChanges());
  }

  async ngAfterViewInit(): Promise<void> {
    await this.setupDevices();
  }

  ngOnDestroy(): void {
    this.aiSub?.unsubscribe();
    this.stopCameraStream();
  }

  reload(): void {
    const enviroPost = this.data.getEnviroPost();
    if (enviroPost) {
      this.enviro_post = enviroPost;
    }
    if (!Array.isArray(this.enviro_post.offence_images)) {
      this.enviro_post.offence_images = [];
    }
    if (!Array.isArray(this.enviro_post.image_meta)) {
      this.enviro_post.image_meta = [];
    }
    while (this.enviro_post.image_meta.length < this.enviro_post.offence_images.length) {
      this.enviro_post.image_meta.push({ key: this.newImageKey(), label: '' });
    }
    if (this.enviro_post.image_meta.length > this.enviro_post.offence_images.length) {
      this.enviro_post.image_meta.length = this.enviro_post.offence_images.length;
    }
  }

  get photoCount(): number {
    return this.enviro_post.offence_images?.length || 0;
  }

  async capture(): Promise<void> {
    this.reload();

    if (this.photoCount >= this.maxPhotos) {
      await this.presentAlert('Limit exceeded', `FPN images cannot exceed ${this.maxPhotos}.`);
      return;
    }

    const videoEl = this.video?.nativeElement;
    const canvasEl = this.canvas?.nativeElement;
    if (!videoEl || !canvasEl) {
      await this.presentAlert('Camera', 'Camera is not ready yet. Please wait a moment.');
      return;
    }

    const context = canvasEl.getContext('2d');
    if (!context) {
      return;
    }

    context.clearRect(0, 0, this.width, this.height);
    context.drawImage(videoEl, 0, 0, this.width, this.height);
    const capturedImage = canvasEl.toDataURL('image/jpeg', 0.72);
    this.enviro_post.offence_images.push(capturedImage);
    this.enviro_post.image_meta.push({ key: this.newImageKey(), label: '' });
    this.saveEnviroData();
    await this.compressLastImage();
  }

  labelFor(idx: number): PhotoLabel {
    return this.enviro_post.image_meta?.[idx]?.label || '';
  }

  statusFor(idx: number): string {
    const meta = this.enviro_post.image_meta?.[idx];
    if (!meta?.key || !this.enviro_post.case_key) {
      return '';
    }
    return this.ai.status(this.enviro_post.case_key, meta.key);
  }

  setLabel(idx: number, label: PhotoLabel): void {
    this.reload();
    const meta = this.enviro_post.image_meta?.[idx];
    const image = this.enviro_post.offence_images?.[idx];
    if (!meta || !image) {
      return;
    }

    meta.label = label;
    this.saveEnviroData();
    if (label === 'other') {
      this.ai.skipPhoto(this.enviro_post, meta.key);
      return;
    }
    if (label === 'offender' || label === 'evidence') {
      this.ai.reviewPhoto(this.enviro_post, meta.key, label, image, this.offenceName());
    }
  }

  removePhoto(idx: number): void {
    this.reload();
    const meta = this.enviro_post.image_meta?.[idx];
    if (meta?.key) {
      this.ai.dropPhoto(this.enviro_post.case_key, meta.key);
    }
    this.enviro_post.offence_images.splice(idx, 1);
    this.enviro_post.image_meta.splice(idx, 1);
    this.saveEnviroData();
  }

  private async setupDevices(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.error = 'Camera is not available on this device';
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }
      });
      this.mediaStream = stream;
      if (this.video?.nativeElement) {
        this.video.nativeElement.srcObject = stream;
        await this.video.nativeElement.play();
      }
      this.error = '';
    } catch {
      this.error = 'Unable to open the camera. Check permissions and try again';
    }
  }

  private stopCameraStream(): void {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }

    if (this.video?.nativeElement) {
      this.video.nativeElement.srcObject = null;
    }
  }

  private async compressLastImage(): Promise<void> {
    const images = this.enviro_post.offence_images;
    if (!images.length) {
      return;
    }

    const lastIndex = images.length - 1;
    const lastImage = images[lastIndex];
    const maxBytes = 220000;
    if (estimateDataUrlBytes(lastImage) <= maxBytes) {
      return;
    }

    try {
      this.enviro_post.offence_images[lastIndex] = await compressDataUrl(lastImage, maxBytes);
      this.saveEnviroData();
    } catch {
      // Keep the original capture if compression fails.
    }
  }

  private offenceName(): string {
    return this.data.findOffenceById(this.enviro_post.offence_id)?.name || '';
  }

  private newImageKey(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  private saveEnviroData(): void {
    this.data.setEnviroPost(this.enviro_post);
    this.photosChanged.emit(this.photoCount);
  }

  private async presentAlert(header: string, message: string): Promise<void> {
    const alert = await this.alertController.create({
      header,
      message,
      buttons: ['Okay'],
    });
    await alert.present();
  }
}
