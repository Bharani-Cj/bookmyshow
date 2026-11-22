import { randomBytes, randomInt } from 'node:crypto';
import type { AlertDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import type { Evaluation } from '@/domain/watch';
import type { Contact } from '@/generated/prisma/client';
import { Logger } from '../lib/Logger';
import type { DesktopAlarm } from '../notify/DesktopAlarm';
import type { SendResult, WhatsAppProvider } from '../notify/whatsapp/WhatsAppProvider';
import { AlertRepository, type AlertRow } from '../repositories/AlertRepository';
import type { ContactRepository } from '../repositories/DirectoryRepository';
import type { WatchRow } from '../repositories/WatchRepository';
import { AckParser } from './AckParser';
import type { AlertComposer } from '@/domain/AlertComposer';

const MIN_REPEAT_SEC = 30;

/**
 * Raises alerts and keeps re-sending them on WhatsApp until someone acknowledges
 * (reply "OK", tap the link, the dashboard, or the desktop dialog) or the repeat limit is hit.
 */
export class AlertService {
  private readonly log = new Logger('alerts');
  private readonly spoken = new Map<string, string>();

  constructor(
    private readonly alerts: AlertRepository,
    private readonly contacts: ContactRepository,
    private readonly whatsapp: WhatsAppProvider,
    private readonly desktop: DesktopAlarm,
    private readonly composer: AlertComposer,
  ) {}

  /** Create a ringing alert for a watch and send the first message right away. */
  async raise(watch: WatchRow, ev: Evaluation): Promise<AlertRow> {
    const msg = this.composer.compose(
      {
        kind: watch.kind,
        name: watch.name,
        movieTitle: watch.movieTitle,
        formats: watch.formats,
        venueName: watch.venue?.name,
        regionSlug: watch.regionSlug,
        note: watch.note,
      },
      ev,
    );
    const alert = await this.alerts.create({
      watchId: watch.id,
      title: msg.title,
      body: msg.body,
      bookingUrl: msg.bookingUrl,
      token: randomBytes(18).toString('base64url'),
      ackCode: String(randomInt(1000, 10000)),
      repeatEverySec: Math.max(MIN_REPEAT_SEC, watch.repeatEverySec),
      maxRepeats: Math.max(0, watch.maxRepeats),
      nextSendAt: new Date(),
    });
    this.spoken.set(alert.id, msg.spoken);
    this.log.info(`🔔 ${alert.title}`);
    await this.dispatch(alert, watch);
    return alert;
  }

  /** Send every alert whose next reminder is due. Returns how many were sent. */
  async dispatchDue(loadWatch: (id: string) => Promise<WatchRow | null>): Promise<number> {
    const due = await this.alerts.due();
    let sent = 0;
    for (const a of due) {
      const watch = await loadWatch(a.watchId);
      if (!watch) continue;
      if (await this.dispatch(a, watch)) sent++;
    }
    const ringing = await this.alerts.ringing();
    this.desktop.reconcile(new Set(ringing.map((r) => r.id)));
    return sent;
  }

  /** One send round: every recipient + desktop. Claims the slot first so it never double-sends. */
  private async dispatch(alert: AlertRow, watch: WatchRow): Promise<boolean> {
    const next = new Date(Date.now() + alert.repeatEverySec * 1000);
    if (!(await this.alerts.claim(alert, next))) return false;

    const attempt = alert.attempts + 1;
    const recipients = await this.recipientsFor(watch);
    const text = this.composer.render(alert, attempt, this.whatsapp.supportsReplies);

    if (!recipients.length) {
      await this.alerts.addDelivery({ alertId: alert.id, channel: 'whatsapp', provider: this.whatsapp.id, attempt, ok: false, error: 'No WhatsApp recipients — add one in Settings' });
      this.log.warn(`alert ${alert.id}: no recipients configured`);
    }
    for (const c of recipients) {
      const res: SendResult = await this.whatsapp.send({ to: c.phone, text, ackCode: alert.ackCode });
      await this.alerts.addDelivery({
        alertId: alert.id,
        contactId: c.id,
        phone: c.phone,
        channel: 'whatsapp',
        provider: this.whatsapp.id,
        attempt,
        ok: res.ok,
        providerMessageId: res.messageId,
        error: res.error,
      });
      if (res.ok) this.log.info(`sent #${attempt} to ${Phone.mask(c.phone)} via ${this.whatsapp.id}`);
      else this.log.warn(`send #${attempt} to ${Phone.mask(c.phone)} failed: ${res.error}`);
    }

    if (watch.desktopAlarm && this.desktop.supported) {
      void this.desktop.ring(alert.id, alert.title, this.spoken.get(alert.id) ?? alert.title, () => void this.acknowledge({ id: alert.id }, 'desktop'));
      await this.alerts.addDelivery({ alertId: alert.id, channel: 'desktop', provider: 'macos', attempt, ok: true });
    }

    const exhausted = alert.maxRepeats > 0 && attempt >= alert.maxRepeats + 1;
    await this.alerts.update(alert.id, {
      attempts: attempt,
      lastSentAt: new Date(),
      ...(exhausted ? { status: 'EXHAUSTED', nextSendAt: null } : {}),
    });
    if (exhausted) {
      this.desktop.stop(alert.id);
      this.log.warn(`alert ${alert.id} exhausted after ${attempt} sends without acknowledgement`);
    }
    return true;
  }

  async acknowledge(where: { id?: string; token?: string }, via: string): Promise<AlertDTO | null> {
    const found = where.id ? await this.alerts.findById(where.id) : where.token ? await this.alerts.findByToken(where.token) : null;
    if (!found) return null;
    const acked = await this.alerts.acknowledge(found.id, via);
    if (!acked) return AlertRepository.toDTO(found); // already acknowledged/cancelled
    this.desktop.stop(found.id);
    this.spoken.delete(found.id);
    this.log.info(`✅ alert ${found.id} acknowledged via ${via}`);
    await this.confirm(acked, via);
    return AlertRepository.toDTO(acked);
  }

  /** Handle a WhatsApp reply. "OK 4821" targets one alert; plain "OK" stops everything ringing for that number. */
  async acknowledgeFromReply(provider: string, from: string, text: string): Promise<AlertDTO[]> {
    const parsed = AckParser.parse(text);
    let targets: AlertRow[] = [];
    if (parsed.ack) {
      targets = await this.alerts.ringingDeliveredTo(from, parsed.code);
      if (!targets.length && parsed.code) targets = await this.alerts.ringingByCode(parsed.code);
      if (!targets.length && parsed.code) targets = await this.alerts.ringingDeliveredTo(from);
    }
    await this.alerts.logInbound({ provider, fromPhone: from, body: text.slice(0, 1000), alertIds: targets.map((t) => t.id) });
    const out: AlertDTO[] = [];
    for (const t of targets) {
      const r = await this.acknowledge({ id: t.id }, `WhatsApp reply from ${Phone.mask(from)}`);
      if (r) out.push(r);
    }
    if (parsed.ack && !targets.length) this.log.info(`reply "${text.slice(0, 40)}" from ${Phone.mask(from)} — nothing was ringing`);
    return out;
  }

  async cancel(id: string): Promise<AlertDTO | null> {
    const a = await this.alerts.findById(id);
    if (!a || a.status !== 'RINGING') return a ? AlertRepository.toDTO(a) : null;
    this.desktop.stop(id);
    return AlertRepository.toDTO(await this.alerts.update(id, { status: 'CANCELLED', nextSendAt: null }));
  }

  /** One-off message to the watch's recipients (e.g. "watcher can't read BookMyShow"). */
  async notice(watch: WatchRow, text: string): Promise<void> {
    for (const c of await this.recipientsFor(watch)) {
      const res = await this.whatsapp.send({ to: c.phone, text });
      if (!res.ok) this.log.warn(`notice to ${Phone.mask(c.phone)} failed: ${res.error}`);
    }
  }

  async sendTest(phone?: string): Promise<{ to: string; result: SendResult }[]> {
    const list = phone ? [{ phone }] : await this.contacts.defaults();
    const text = `👋 *BookMyShow alerts* test message.\nIf you can read this, WhatsApp alerts are working.${this.whatsapp.supportsReplies ? '\n\nReply *OK* to try acknowledging (nothing is ringing, so nothing happens).' : ''}`;
    const out = [];
    for (const c of list) out.push({ to: c.phone, result: await this.whatsapp.send({ to: c.phone, text }) });
    return out;
  }

  private async recipientsFor(watch: WatchRow): Promise<Contact[]> {
    const own = watch.recipients.map((r) => r.contact);
    return own.length ? own : this.contacts.defaults();
  }

  private async confirm(alert: AlertRow, via: string) {
    const phones = new Set((await this.alerts.deliveries([alert.id])).filter((d) => d.ok && d.phone).map((d) => d.phone!));
    const text = this.composer.confirmation(alert.title, via.startsWith('WhatsApp') ? 'WhatsApp reply' : via);
    for (const phone of phones) {
      const res = await this.whatsapp.send({ to: phone, text });
      if (!res.ok) this.log.warn(`confirmation to ${Phone.mask(phone)} failed: ${res.error}`);
    }
  }
}
