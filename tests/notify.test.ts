import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AlertComposer } from '@/domain/AlertComposer';
import { Phone } from '@/domain/phone';
import { parseBmsMovieUrl, parseBmsVenueUrl } from '@/domain/schemas';
import type { ShowMatch } from '@/domain/watch';
import { AckParser } from '@/server/alerts/AckParser';
import { MetaCloudProvider, TwilioProvider } from '@/server/notify/whatsapp/providers';

describe('AckParser', () => {
  it.each([
    ['OK', true, undefined],
    ['ok thanks', true, undefined],
    ['Okay 4821', true, '4821'],
    ['got it', true, undefined],
    ['👍', true, undefined],
    ['✅', true, undefined],
    ['ack:4821', true, '4821'],
    ['4821', true, '4821'],
    ['booked!', true, undefined],
    ['what time is the show?', false, undefined],
    ['no', false, undefined],
    ['okra', false, undefined],
  ])('%s → ack=%s code=%s', (text, ack, code) => {
    const r = AckParser.parse(text);
    expect(r.ack).toBe(ack);
    expect(r.code).toBe(code);
  });
});

describe('Phone', () => {
  it('normalises Indian numbers to E.164', () => {
    expect(Phone.normalize('98765 43210')).toBe('+919876543210');
    expect(Phone.normalize('098765-43210')).toBe('+919876543210');
    expect(Phone.normalize('+91 98765 43210')).toBe('+919876543210');
    expect(Phone.normalize('whatsapp:+919876543210')).toBe('+919876543210');
    expect(Phone.normalize('919876543210', '')).toBe('+919876543210');
    expect(Phone.normalize('12')).toBeNull();
  });
  it('masks numbers for logs and UI', () => {
    expect(Phone.mask('+919876543210')).toBe('+91 98••• ••210');
  });
});

describe('Meta webhook', () => {
  const meta = new MetaCloudProvider({ token: 't', phoneNumberId: '1', verifyToken: 'v', appSecret: 'secret', apiVersion: 'v24.0', template: '', templateLang: 'en' });

  it('reads text replies and "Got it" button taps', () => {
    const body = {
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  { from: '919876543210', type: 'text', text: { body: 'OK' } },
                  { from: '919876543210', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'ack:4821', title: '✅ Got it' } } },
                ],
              },
            },
          ],
        },
      ],
    };
    expect(meta.parseWebhook(body)).toEqual([
      { from: '+919876543210', text: 'OK' },
      { from: '+919876543210', text: 'ack:4821' },
    ]);
  });

  it('verifies the X-Hub-Signature-256 header', () => {
    const raw = '{"entry":[]}';
    const sig = 'sha256=' + createHmac('sha256', 'secret').update(raw).digest('hex');
    expect(meta.verifySignature(raw, sig)).toBe(true);
    expect(meta.verifySignature(raw, 'sha256=deadbeef')).toBe(false);
    expect(meta.verifySignature(raw, null)).toBe(false);
  });

  it('answers the subscription handshake only with the right token', () => {
    expect(meta.verifySubscription(new URLSearchParams('hub.mode=subscribe&hub.verify_token=v&hub.challenge=42'))).toBe('42');
    expect(meta.verifySubscription(new URLSearchParams('hub.mode=subscribe&hub.verify_token=x&hub.challenge=42'))).toBeNull();
  });
});

describe('Twilio webhook', () => {
  const twilio = new TwilioProvider({ accountSid: 'AC1', authToken: 'tok', from: 'whatsapp:+14155238886' });
  it('validates X-Twilio-Signature', () => {
    const url = 'https://example.com/api/webhooks/whatsapp/twilio';
    const params = { From: 'whatsapp:+919876543210', Body: 'OK' };
    const sig = createHmac('sha1', 'tok').update(url + 'BodyOK' + 'Fromwhatsapp:+919876543210').digest('base64');
    expect(twilio.verifySignature(url, params, sig)).toBe(true);
    expect(twilio.verifySignature(url, { ...params, Body: 'NO' }, sig)).toBe(false);
    expect(twilio.parseWebhook(params)).toEqual([{ from: '+919876543210', text: 'OK' }]);
  });
});

describe('AlertComposer', () => {
  const m = (time: string, code: string, availability: string): ShowMatch => ({
    key: code,
    movieTitle: 'O.M Operation Mole',
    eventCode: 'ET00504901',
    variantName: 'O.M Operation Mole',
    venueCode: 'BWCB',
    venueName: 'Broadway Cinemas: Coimbatore',
    dateCode: '20261122',
    time,
    timeCode: code,
    attributes: 'EPIQ',
    screenName: 'EPIQ',
    availability,
    bookable: true,
    minPrice: 300,
    maxPrice: 300,
    categories: [{ name: 'ELITE', price: 300, availability }],
    bookingUrl: 'https://in.bookmyshow.com/movies/coimbatore/om-operation-mole/buytickets/ET00504901/20261122',
  });
  const composer = new AlertComposer('http://192.168.1.20:3000');
  const c = composer.compose(
    { kind: 'BOOKINGS_OPEN', name: 'x', movieTitle: 'O.M Operation Mole', formats: ['EPIQ'], venueName: 'Broadway Cinemas: Coimbatore', regionSlug: 'coimbatore', note: 'Middle rows' },
    { status: 'AVAILABLE', summary: '', fire: true, matches: [m('07:55 PM', '1955', 'ALMOST_FULL'), m('11:35 PM', '2335', 'AVAILABLE')], dateFacts: [] },
  );

  it('writes a readable WhatsApp message with times, prices and the booking link', () => {
    expect(c.title).toBe('O.M Operation Mole EPIQ is open at Broadway Cinemas, Sun 22 Nov');
    expect(c.body).toContain('*O.M Operation Mole* · EPIQ');
    expect(c.body).toContain('07:55 PM — EPIQ · Almost full · ELITE ₹300');
    expect(c.body).toContain('👉 Book: https://in.bookmyshow.com/');
    expect(c.body).toContain('📝 Middle rows');
  });

  it('adds reminder header and stop instructions', () => {
    const text = composer.render({ body: c.body, ackCode: '4821', token: 'tok', maxRepeats: 0 }, 3, true);
    expect(text.startsWith('🔁 *Reminder 2*')).toBe(true);
    expect(text).toContain('Reply *OK* to stop these alerts (or *OK 4821*)');
    expect(text).toContain('http://192.168.1.20:3000/ack/tok');
    expect(text.length).toBeLessThan(1024); // fits a Meta interactive message body
  });
});

describe('BookMyShow links', () => {
  it('parses movie and theatre links', () => {
    expect(parseBmsMovieUrl('https://in.bookmyshow.com/movies/coimbatore/om-operation-mole/buytickets/ET00504901/20261120?etCodes=ET00504901')).toEqual({
      regionSlug: 'coimbatore',
      slug: 'om-operation-mole',
      eventCode: 'ET00504901',
      dateCode: '20261120',
    });
    expect(parseBmsMovieUrl('https://in.bookmyshow.com/movies/coimbatore/avengers-doomsday/ET00439706')?.eventCode).toBe('ET00439706');
    expect(parseBmsVenueUrl('https://in.bookmyshow.com/cinemas/coimbatore/broadway-cinemas-coimbatore/buytickets/BWCB/20261122')).toEqual({
      regionSlug: 'coimbatore',
      slug: 'broadway-cinemas-coimbatore',
      code: 'BWCB',
    });
  });
});
