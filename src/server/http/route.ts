import { NextResponse } from 'next/server';
import { Logger } from '../lib/Logger';
import { ValidationError } from '../services/errors';

const log = new Logger('api');

export type Params<K extends string = 'id'> = { params: Promise<Record<K, string>> };

// Matched by name, not instanceof: in dev, hot reloads can leave two copies of a class around.
const is = (err: unknown, name: string): err is Error & Record<string, unknown> => err instanceof Error && err.name === name;

/** Wraps a route handler: JSON out, domain errors → proper HTTP status. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A): Promise<Response> => {
    try {
      const out = await fn(...args);
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true });
    } catch (err) {
      if (is(err, 'ValidationError')) return NextResponse.json({ error: err.message, fields: err.fields }, { status: 422 });
      if (is(err, 'ZodError') || is(err, '$ZodError')) {
        const issues = (err as unknown as { issues: { path: PropertyKey[]; message: string }[] }).issues;
        const fields: Record<string, string> = {};
        for (const i of issues) fields[String(i.path[0] ?? 'form')] ??= i.message;
        return NextResponse.json({ error: issues[0]?.message ?? 'Invalid input', fields }, { status: 422 });
      }
      if (is(err, 'NotFoundError')) return NextResponse.json({ error: err.message }, { status: 404 });
      if (is(err, 'BmsBlockedError')) return NextResponse.json({ error: err.message }, { status: 503 });
      if (is(err, 'BmsLayoutError')) return NextResponse.json({ error: err.message }, { status: 502 });
      if (is(err, 'WorkerOfflineError')) return NextResponse.json({ error: err.message }, { status: 503 });
      if (is(err, 'WorkerTimeoutError')) return NextResponse.json({ error: err.message }, { status: 504 });
      log.error('unhandled', err);
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Something went wrong' }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ValidationError({ form: 'Request body must be JSON' });
  }
}
