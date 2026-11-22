import { BmsLayoutError } from '../BmsBrowser';

// The page state is untyped JSON from BookMyShow; parsers narrow it field by field.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

/** Shared helpers for reading RTK-Query slices out of `__INITIAL_STATE__`. */
export abstract class StateParser<T> {
  abstract readonly slices: string[];

  abstract parse(state: Record<string, unknown>, ctx: ParseContext): T;

  /** `state[slice].queries[<key starting with prefix>]` — throws if missing or failed. */
  protected query(state: Record<string, unknown>, slice: string, prefix: string): Json {
    const queries = (state[slice] as Json)?.queries;
    if (!queries || typeof queries !== 'object') {
      throw new BmsLayoutError(`Page data has no "${slice}" queries — BookMyShow layout may have changed`);
    }
    const key = Object.keys(queries).find((k) => k.startsWith(prefix));
    if (!key) throw new BmsLayoutError(`Page data has no "${prefix}…" query in "${slice}"`);
    const entry = queries[key];
    if (entry?.status !== 'fulfilled') {
      const err = entry?.error ? JSON.stringify(entry.error).slice(0, 200) : entry?.status;
      throw new BmsLayoutError(`BookMyShow query ${key} did not succeed: ${err}`);
    }
    return entry.data;
  }

  protected static num(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  protected static str(v: unknown): string | undefined {
    if (v === null || v === undefined) return undefined;
    const s = String(v).trim();
    return s ? s : undefined;
  }

  /** "https://in.bookmyshow.com/cinemas/coimbatore/broadway-cinemas-coimbatore/buytickets/BWCB/20261122" */
  protected static venueFromUrl(url?: string): { regionSlug: string; slug: string; code: string } | null {
    const m = url && /\/cinemas\/([^/]+)\/([^/]+)\/buytickets\/([A-Z0-9]+)/i.exec(url);
    return m ? { regionSlug: m[1], slug: m[2], code: m[3] } : null;
  }

  /** Depth-first search for the first object satisfying `pred`. */
  protected static find(root: Json, pred: (o: Json) => boolean, depth = 0): Json | undefined {
    if (!root || typeof root !== 'object' || depth > 14) return undefined;
    if (!Array.isArray(root) && pred(root)) return root;
    for (const v of Array.isArray(root) ? root : Object.values(root)) {
      const hit = StateParser.find(v, pred, depth + 1);
      if (hit) return hit;
    }
    return undefined;
  }
}

export interface ParseContext {
  requestedDate?: string;
  url: string;
  finalUrl: string;
}
