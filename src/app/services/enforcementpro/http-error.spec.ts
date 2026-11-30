import { readableHttpError } from './http-error';

describe('readableHttpError', () => {
    const html = '<!DOCTYPE html> <html lang="en"> <head> <title>Too Many Requests</title>';

    it('uses a server message when it is plain text', () => {
        expect(readableHttpError(422, { message: 'Please provide offender Ethnicity.' }, '/api/app/enviro1'))
            .toBe('Please provide offender Ethnicity.');
    });

    it('does not show the Laravel HTML error page', () => {
        expect(readableHttpError(429, { message: html }, '/api/app/enviro1'))
            .toBe('Too many requests. Wait a moment and try again.');
        expect(readableHttpError(500, { message: html }, '/api/app/sites/1/fpn'))
            .toBe('Http failure response for /api/app/sites/1/fpn: 500 Error');
    });
});
