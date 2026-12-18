import { Injectable } from '@angular/core';
import html2canvas from 'html2canvas';
import { ThermalPrinterService } from './thermal-printer.service';

@Injectable({
    providedIn: 'root'
})
export class OfflineTicketService {
    constructor(
        private printer: ThermalPrinterService
    ) {}

    async printHtml(ticketHTML: string): Promise<void> {
        let container: HTMLDivElement | null = null;
        let styleElement: HTMLStyleElement | null = null;
        const receiptWidth = ThermalPrinterService.receiptWidthPx;

        try {
            const fragment = this.receiptFragment(ticketHTML);
            styleElement = document.createElement('style');
            styleElement.textContent = `
                ${fragment.styles}
                .offline-receipt, .offline-receipt * { box-sizing: border-box; }
                .offline-receipt {
                    width: ${receiptWidth}px;
                    max-width: ${receiptWidth}px;
                    margin: 0;
                    padding: 0 15px 0 5px;
                    background: #ffffff;
                    color: #000000;
                    font-family: "SST Typewriter", monospace;
                }
                .offline-receipt img, .offline-receipt svg, .offline-receipt table {
                    max-width: 100% !important;
                    height: auto !important;
                }
                .offline-receipt h1 { font-size: 28px !important; margin: 0 0 8px 0; }
                .offline-receipt h4 { font-size: 26px !important; }
                .offline-receipt h5 { font-size: 24px !important; }
                .offline-receipt p, .offline-receipt a, .offline-receipt td, .offline-receipt small { font-size: 20px !important; }
            `;
            document.head.appendChild(styleElement);

            container = document.createElement('div');
            container.className = 'offline-receipt';
            container.style.position = 'absolute';
            container.style.left = '-9999px';
            container.style.top = '0';
            container.style.width = `${receiptWidth}px`;
            container.style.maxWidth = `${receiptWidth}px`;
            container.style.background = '#ffffff';
            container.style.overflow = 'hidden';
            container.innerHTML = fragment.body;
            document.body.appendChild(container);
            this.fitImages(container, receiptWidth);
            await this.waitForImages(container);

            const height = Math.max(1, Math.ceil(container.scrollHeight));
            const canvas = await html2canvas(container, {
                width: receiptWidth,
                height,
                windowWidth: receiptWidth,
                scale: 1,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false
            });
            const trimmed = this.trimReceiptCanvas(canvas);
            const base64Data = trimmed.toDataURL('image/png').split(',')[1];
            await this.printer.printBase64Image(base64Data);
        } finally {
            if (container?.parentNode) {
                document.body.removeChild(container);
            }
            if (styleElement?.parentNode) {
                document.head.removeChild(styleElement);
            }
        }
    }

    private receiptFragment(ticketHTML: string): { styles: string; body: string } {
        const styles = Array.from(ticketHTML.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi))
            .map((match) => match[1])
            .join('\n');
        const bodyMatch = ticketHTML.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
        return {
            styles,
            body: bodyMatch ? bodyMatch[1] : ticketHTML,
        };
    }

    private fitImages(container: HTMLElement, receiptWidth: number): void {
        container.querySelectorAll('img').forEach((img) => {
            img.style.maxWidth = '100%';
            img.style.height = 'auto';
            const stated = Number(img.getAttribute('width'));
            if (stated > receiptWidth - 20) {
                img.style.width = '100%';
            }
        });
    }

    private waitForImages(container: HTMLElement): Promise<void> {
        const pending = Array.from(container.querySelectorAll('img')).map((img) => {
            if (img.complete) {
                return Promise.resolve();
            }
            return new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
            });
        });
        return Promise.all(pending).then(() => undefined);
    }

    private trimReceiptCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
        const context = source.getContext('2d');
        if (!context || source.width === 0 || source.height === 0) {
            return source;
        }

        const { width, height } = source;
        const pixels = context.getImageData(0, 0, width, height).data;
        const blank = (y: number) => {
            for (let x = 0; x < width; x += 3) {
                const index = (y * width + x) * 4;
                if (pixels[index] < 245 || pixels[index + 1] < 245 || pixels[index + 2] < 245) {
                    return false;
                }
            }
            return true;
        };

        let bottom = height - 1;
        while (bottom > 20 && blank(bottom)) {
            bottom -= 1;
        }

        const trimmedHeight = Math.min(height, bottom + 24);
        if (trimmedHeight >= height - 8) {
            return source;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = trimmedHeight;
        const next = canvas.getContext('2d');
        if (!next) {
            return source;
        }
        next.fillStyle = '#ffffff';
        next.fillRect(0, 0, width, trimmedHeight);
        next.drawImage(source, 0, 0);
        return canvas;
    }
}
