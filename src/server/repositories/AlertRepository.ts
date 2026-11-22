import type { AlertDTO, DeliveryDTO } from '@/domain/dto';
import type { Alert, AlertDelivery, Contact, Prisma } from '@/generated/prisma/client';
import type { Db } from '../db';

export type AlertRow = Alert & { watch: { name: string } };
type DeliveryRow = AlertDelivery & { contact: Contact | null };

/** Persistence for alerts (a ringing notification) and each delivery attempt. */
export class AlertRepository {
  constructor(private readonly db: Db) {}

  create(data: Prisma.AlertUncheckedCreateInput): Promise<AlertRow> {
    return this.db.alert.create({ data, include: { watch: { select: { name: true } } } });
  }

  findById(id: string): Promise<AlertRow | null> {
    return this.db.alert.findUnique({ where: { id }, include: { watch: { select: { name: true } } } });
  }

  findByToken(token: string): Promise<AlertRow | null> {
    return this.db.alert.findUnique({ where: { token }, include: { watch: { select: { name: true } } } });
  }

  ringing(): Promise<AlertRow[]> {
    return this.db.alert.findMany({ where: { status: 'RINGING' }, include: { watch: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
  }

  ringingForWatch(watchId: string): Promise<Alert | null> {
    return this.db.alert.findFirst({ where: { watchId, status: 'RINGING' } });
  }

  due(now = new Date()): Promise<AlertRow[]> {
    return this.db.alert.findMany({
      where: { status: 'RINGING', nextSendAt: { lte: now } },
      include: { watch: { select: { name: true } } },
      orderBy: { nextSendAt: 'asc' },
      take: 20,
    });
  }

  /** Atomically reserve the next send slot (prevents double sends across processes). */
  async claim(a: Alert, nextSendAt: Date): Promise<boolean> {
    const res = await this.db.alert.updateMany({
      where: { id: a.id, status: 'RINGING', nextSendAt: a.nextSendAt },
      data: { nextSendAt },
    });
    return res.count === 1;
  }

  update(id: string, data: Prisma.AlertUncheckedUpdateInput) {
    return this.db.alert.update({ where: { id }, data, include: { watch: { select: { name: true } } } });
  }

  /** Mark acknowledged only if still ringing; returns null when it wasn't. */
  async acknowledge(id: string, via: string): Promise<AlertRow | null> {
    const res = await this.db.alert.updateMany({
      where: { id, status: { in: ['RINGING', 'EXHAUSTED'] } },
      data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date(), acknowledgedVia: via, nextSendAt: null },
    });
    return res.count ? this.findById(id) : null;
  }

  /** Ringing alerts that were delivered to `phone`, optionally narrowed to an ack code. */
  ringingDeliveredTo(phone: string, code?: string): Promise<AlertRow[]> {
    return this.db.alert.findMany({
      where: { status: 'RINGING', ...(code ? { ackCode: code } : {}), deliveries: { some: { phone } } },
      include: { watch: { select: { name: true } } },
    });
  }

  ringingByCode(code: string): Promise<AlertRow[]> {
    return this.db.alert.findMany({ where: { status: 'RINGING', ackCode: code }, include: { watch: { select: { name: true } } } });
  }

  recent(take = 20, watchId?: string): Promise<AlertRow[]> {
    return this.db.alert.findMany({
      where: watchId ? { watchId } : {},
      include: { watch: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  addDelivery(data: Prisma.AlertDeliveryUncheckedCreateInput) {
    return this.db.alertDelivery.create({ data });
  }

  deliveries(alertIds: string[]): Promise<DeliveryRow[]> {
    if (!alertIds.length) return Promise.resolve([]);
    return this.db.alertDelivery.findMany({ where: { alertId: { in: alertIds } }, include: { contact: true }, orderBy: { createdAt: 'desc' } });
  }

  logInbound(data: Prisma.InboundMessageUncheckedCreateInput) {
    return this.db.inboundMessage.create({ data });
  }

  static toDTO(a: AlertRow, deliveries?: DeliveryRow[]): AlertDTO {
    return {
      id: a.id,
      watchId: a.watchId,
      watchName: a.watch.name,
      status: a.status,
      title: a.title,
      body: a.body,
      bookingUrl: a.bookingUrl,
      ackCode: a.ackCode,
      attempts: a.attempts,
      maxRepeats: a.maxRepeats,
      repeatEverySec: a.repeatEverySec,
      nextSendAt: a.nextSendAt?.toISOString() ?? null,
      lastSentAt: a.lastSentAt?.toISOString() ?? null,
      acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
      acknowledgedVia: a.acknowledgedVia,
      createdAt: a.createdAt.toISOString(),
      deliveries: deliveries?.filter((d) => d.alertId === a.id).map(AlertRepository.deliveryDTO),
    };
  }

  static deliveryDTO(d: DeliveryRow): DeliveryDTO {
    return {
      id: d.id,
      phone: d.phone,
      contactName: d.contact?.name ?? null,
      channel: d.channel,
      provider: d.provider,
      attempt: d.attempt,
      ok: d.ok,
      error: d.error,
      createdAt: d.createdAt.toISOString(),
    };
  }
}
