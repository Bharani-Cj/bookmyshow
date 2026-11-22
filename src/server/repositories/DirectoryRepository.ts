import type { ContactDTO, VenueDTO } from '@/domain/dto';
import type { VenueRef } from '@/domain/bms';
import type { Contact, Prisma, Venue } from '@/generated/prisma/client';
import type { Db } from '../db';

/** Theatre directory — grows as theatres are seen on BookMyShow. */
export class VenueRepository {
  constructor(private readonly db: Db) {}

  list(regionSlug?: string): Promise<Venue[]> {
    return this.db.venue.findMany({ where: regionSlug ? { regionSlug } : {}, orderBy: [{ isFavorite: 'desc' }, { name: 'asc' }] });
  }

  find(code: string): Promise<Venue | null> {
    return this.db.venue.findUnique({ where: { code } });
  }

  async upsertMany(venues: VenueRef[], fallbackRegion: string): Promise<void> {
    for (const v of venues) {
      if (!v.code || !v.name || !v.slug) continue;
      const data = {
        name: v.name,
        slug: v.slug,
        regionSlug: v.regionSlug ?? fallbackRegion,
        ...(v.address ? { address: v.address } : {}),
        ...(v.latitude ? { latitude: v.latitude } : {}),
        ...(v.longitude ? { longitude: v.longitude } : {}),
        lastSeenAt: new Date(),
      };
      await this.db.venue.upsert({ where: { code: v.code }, create: { code: v.code, ...data }, update: data });
    }
  }

  setFavorite(code: string, isFavorite: boolean) {
    return this.db.venue.update({ where: { code }, data: { isFavorite } });
  }

  static toDTO(v: Venue): VenueDTO {
    return { code: v.code, name: v.name, slug: v.slug, regionSlug: v.regionSlug, address: v.address, isFavorite: v.isFavorite, lastSeenAt: v.lastSeenAt.toISOString() };
  }
}

export class ContactRepository {
  constructor(private readonly db: Db) {}

  list(): Promise<Contact[]> {
    return this.db.contact.findMany({ orderBy: { createdAt: 'asc' } });
  }

  defaults(): Promise<Contact[]> {
    return this.db.contact.findMany({ where: { isDefault: true }, orderBy: { createdAt: 'asc' } });
  }

  findByPhone(phone: string): Promise<Contact | null> {
    return this.db.contact.findUnique({ where: { phone } });
  }

  create(data: Prisma.ContactCreateInput) {
    return this.db.contact.create({ data });
  }

  update(id: string, data: Prisma.ContactUpdateInput) {
    return this.db.contact.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.db.contact.delete({ where: { id } });
  }

  static toDTO(c: Contact): ContactDTO {
    return { id: c.id, name: c.name, phone: c.phone, isDefault: c.isDefault };
  }
}

/** Key/value settings + a small JSON cache for BookMyShow lookups. */
export class KeyValueRepository {
  constructor(private readonly db: Db) {}

  async getSetting<T>(key: string): Promise<T | null> {
    const row = await this.db.setting.findUnique({ where: { key } });
    return (row?.value as T) ?? null;
  }

  setSetting(key: string, value: Prisma.InputJsonValue) {
    return this.db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }

  async getCache<T>(key: string, maxAgeMs: number): Promise<{ data: T; fetchedAt: Date } | null> {
    const row = await this.db.bmsCache.findUnique({ where: { key } });
    if (!row || Date.now() - row.fetchedAt.getTime() > maxAgeMs) return null;
    return { data: row.data as T, fetchedAt: row.fetchedAt };
  }

  setCache(key: string, data: Prisma.InputJsonValue) {
    const fetchedAt = new Date();
    return this.db.bmsCache.upsert({ where: { key }, create: { key, data, fetchedAt }, update: { data, fetchedAt } });
  }
}
