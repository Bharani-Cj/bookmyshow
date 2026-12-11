import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@/generated/prisma/client';
import { LookupCodec } from '@/server/lookups/CatalogLookups';
import { LookupProcessor } from '@/server/lookups/LookupProcessor';
import { LookupRelay } from '@/server/lookups/LookupRelay';
import type { Lookup, LookupRepository } from '@/server/repositories/LookupRepository';
import type { CatalogService } from '@/server/services/CatalogService';
import { ValidationError } from '@/server/services/errors';
import { RelayedCatalogService } from '@/server/services/RelayedCatalogService';

/** The Lookup table, in memory. */
class MemoryLookups {
  readonly rows = new Map<string, Lookup>();
  private seq = 0;

  async create(op: string, args: Prisma.InputJsonValue, key: string) {
    const row: Lookup = { id: `l${++this.seq}`, op, args: args as Lookup['args'], key, status: 'PENDING', result: null, error: null, createdAt: new Date(), startedAt: null, finishedAt: null };
    this.rows.set(row.id, row);
    return { ...row };
  }
  async find(id: string) {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }
  async findActive(key: string, since: Date) {
    return [...this.rows.values()].find((r) => r.key === key && (r.status === 'PENDING' || r.status === 'RUNNING') && r.createdAt >= since) ?? null;
  }
  async claimNext() {
    const next = [...this.rows.values()].find((r) => r.status === 'PENDING');
    if (!next) return null;
    next.status = 'RUNNING';
    return { ...next };
  }
  async succeed(id: string, result: Prisma.InputJsonValue) {
    Object.assign(this.rows.get(id)!, { status: 'DONE', result });
  }
  async fail(id: string, error: Prisma.InputJsonValue) {
    Object.assign(this.rows.get(id)!, { status: 'FAILED', error });
  }
  async failStale() {
    return { count: 0 };
  }
  async purge() {
    return { count: 0 };
  }
}

const online = { worker: async () => ({ online: true }) };
const offline = { worker: async () => ({ online: false }) };
const fast = { waitMs: 1000, pollMs: 5, shareMs: 30_000 };

/** Runs the worker side every few ms, like the worker's lookups loop. */
function pump(processor: LookupProcessor) {
  let on = true;
  void (async () => {
    while (on) {
      await processor.drain();
      await new Promise((r) => setTimeout(r, 5));
    }
  })();
  return () => (on = false);
}

let stopPump: (() => void) | undefined;
afterEach(() => stopPump?.());

function setup(catalog: Partial<CatalogService>, settings = online) {
  const repo = new MemoryLookups();
  const lookups = repo as unknown as LookupRepository;
  const relay = new LookupRelay(lookups, settings, fast);
  const processor = new LookupProcessor(lookups, catalog as CatalogService);
  return { repo, relay, processor };
}

describe('LookupRelay + LookupProcessor', () => {
  it('hands a call to the worker and returns its answer, with missing arguments restored', async () => {
    const theatreDay = vi.fn(async (code: string, date?: string, opts?: { fresh?: boolean }) => ({ code, date, fresh: opts?.fresh }));
    const { relay, processor } = setup({ theatreDay } as unknown as Partial<CatalogService>);
    stopPump = pump(processor);

    const out = await relay.run('theatreDay', ['BWCB', undefined, { fresh: true }]);

    expect(out).toEqual({ code: 'BWCB', fresh: true });
    expect(theatreDay).toHaveBeenCalledWith('BWCB', undefined, { fresh: true });
  });

  it('keeps the error name and form fields, so the API answers with the right status', async () => {
    const resolveLink = async () => {
      throw new ValidationError({ url: 'That is not a BookMyShow movie or theatre link' });
    };
    const { relay, processor } = setup({ resolveLink } as unknown as Partial<CatalogService>);
    stopPump = pump(processor);

    const err = await relay.run('resolveLink', ['https://example.com']).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).name).toBe('ValidationError');
    expect((err as Error).message).toBe('That is not a BookMyShow movie or theatre link');
    expect((err as { fields?: unknown }).fields).toEqual({ url: 'That is not a BookMyShow movie or theatre link' });
  });

  it('joins an identical lookup that is still waiting instead of asking again', async () => {
    const listings = vi.fn(async () => ({ cards: [], fetchedAt: null }));
    const { relay, processor, repo } = setup({ listings } as unknown as Partial<CatalogService>);

    const first = relay.run('listings', ['coimbatore']);
    await vi.waitFor(() => expect(repo.rows.size).toBe(1));
    const second = relay.run('listings', ['coimbatore']);
    await new Promise((r) => setTimeout(r, 20));
    stopPump = pump(processor);
    await Promise.all([first, second]);

    expect(repo.rows.size).toBe(1);
    expect(listings).toHaveBeenCalledTimes(1);
  });

  it('fails fast when the worker is offline, without queueing anything', async () => {
    const { relay, repo } = setup({}, offline);

    await expect(relay.run('listings', [])).rejects.toMatchObject({ name: 'WorkerOfflineError' });
    expect(repo.rows.size).toBe(0);
  });

  it('gives up with a timeout when the worker never answers', async () => {
    const repo = new MemoryLookups();
    const relay = new LookupRelay(repo as unknown as LookupRepository, online, { waitMs: 40, pollMs: 5, shareMs: 0 });

    await expect(relay.run('listings', [])).rejects.toMatchObject({ name: 'WorkerTimeoutError' });
  });

  it('turns an unknown operation into a failed lookup instead of calling anything', async () => {
    const { repo, processor } = setup({});
    const row = await repo.create('dispose', [], 'dispose:[]');

    await processor.drain();

    expect(repo.rows.get(row.id)?.status).toBe('FAILED');
    expect(LookupCodec.parseError(repo.rows.get(row.id)?.error).message).toContain('Unknown lookup');
  });
});

describe('RelayedCatalogService', () => {
  it('relays BookMyShow calls but reads the theatre list from the database itself', async () => {
    const relay = { run: vi.fn(async () => ({ relayed: true })) };
    const venues = { list: vi.fn(async () => []) };
    const settings = { get: async () => ({ regionSlug: 'coimbatore' }) };
    const deps = [undefined, venues, undefined, settings] as unknown as ConstructorParameters<typeof CatalogService>;
    const catalog = new RelayedCatalogService(relay as unknown as LookupRelay, ...deps);

    await expect(catalog.theatreDay('BWCB')).resolves.toEqual({ relayed: true });
    expect(relay.run).toHaveBeenCalledWith('theatreDay', ['BWCB']);

    await catalog.listVenues();
    expect(venues.list).toHaveBeenCalledWith('coimbatore');
    expect(relay.run).toHaveBeenCalledTimes(1);
  });
});
