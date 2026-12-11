import type { Prisma } from '@/generated/prisma/client';
import type { CatalogService } from '../services/CatalogService';

/** CatalogService methods that load BookMyShow pages, so they must run where the browser is. */
export const CATALOG_LOOKUPS = [
  'theatreDay',
  'moviesAtVenue',
  'listings',
  'movieSearch',
  'movieInfo',
  'resolveLink',
  'refreshDirectory',
] as const satisfies readonly (keyof CatalogService)[];

export type CatalogLookup = (typeof CATALOG_LOOKUPS)[number];
export type LookupArgs<K extends CatalogLookup> = Parameters<CatalogService[K]>;
export type LookupResult<K extends CatalogLookup> = Awaited<ReturnType<CatalogService[K]>>;

export const isCatalogLookup = (op: string): op is CatalogLookup => (CATALOG_LOOKUPS as readonly string[]).includes(op);

interface StoredError {
  name?: string;
  message?: string;
  fields?: Record<string, string>;
}

/** How a lookup's arguments, answer and error are stored as JSON in the Lookup table. */
export class LookupCodec {
  /** Arguments as JSON. JSON has no `undefined`, so missing arguments are stored as null. */
  static args(args: readonly unknown[]): Prisma.InputJsonArray {
    return JSON.parse(JSON.stringify(args.map((a) => (a === undefined ? null : a))));
  }

  /** Arguments back from JSON: null → undefined, so the method's default parameters apply again. */
  static parseArgs(json: unknown): unknown[] {
    return Array.isArray(json) ? json.map((a) => (a === null ? undefined : a)) : [];
  }

  /** Identical calls get the same key, so requests made close together can share one lookup. */
  static key(op: string, args: Prisma.InputJsonArray): string {
    return `${op}:${JSON.stringify(args)}`;
  }

  /** The answer, wrapped so a null or array result is still a JSON object. */
  static result(value: unknown): Prisma.InputJsonObject {
    return JSON.parse(JSON.stringify({ value: value ?? null }));
  }

  static parseResult(json: unknown): unknown {
    return (json as { value?: unknown } | null)?.value ?? null;
  }

  /** Keeps the error's name (and form fields), which the API uses to pick the HTTP status. */
  static error(err: unknown): Prisma.InputJsonObject {
    const e = err instanceof Error ? err : new Error(String(err));
    const fields = (e as { fields?: unknown }).fields;
    const stored: StoredError = { name: e.name, message: e.message };
    if (fields && typeof fields === 'object') stored.fields = fields as Record<string, string>;
    return stored as Prisma.InputJsonObject;
  }

  /** The stored error as an Error again, with the same name (and form fields). */
  static parseError(json: unknown): Error {
    const s = (json ?? {}) as StoredError;
    const err = new Error(s.message ?? 'The lookup failed');
    err.name = s.name ?? 'Error';
    if (s.fields) Object.assign(err, { fields: s.fields });
    return err;
  }
}
