export function readableHttpError(status: number, payload: any, url: string): string {
    const serverMessage = payload?.message || payload?.error;

    if (typeof serverMessage === 'string' && serverMessage.trim() && !looksLikeHtml(serverMessage)) {
        return serverMessage.trim();
    }

    if (status === 429) {
        return 'Too many requests. Wait a moment and try again.';
    }

    if (status === 0) {
        return 'Could not reach the server.';
    }

    const statusText = status === 0 ? 'Unknown Error' : 'Error';
    return `Http failure response for ${url}: ${status} ${statusText}`;
}

function looksLikeHtml(value: string): boolean {
    const sample = value.trim().slice(0, 300).toLowerCase();
    return sample.startsWith('<!doctype')
        || sample.startsWith('<html')
        || sample.includes('<head')
        || sample.includes('<title');
}
