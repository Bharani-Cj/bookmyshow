/** Errors the API layer turns into 4xx / 5xx responses (see server/http/route.ts). */
export class ValidationError extends Error {
  constructor(readonly fields: Record<string, string>) {
    super(Object.values(fields)[0] ?? 'Invalid input');
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}

/** The website needs BookMyShow, which only the worker can load, and the worker isn't running. */
export class WorkerOfflineError extends Error {
  constructor() {
    super("The worker isn't running, so BookMyShow can't be loaded. Check the worker service on Railway.");
    this.name = 'WorkerOfflineError';
  }
}

/** The worker took the lookup but hasn't answered in time (it keeps going and caches the result). */
export class WorkerTimeoutError extends Error {
  constructor() {
    super('The worker is still loading this from BookMyShow. Try again in a minute.');
    this.name = 'WorkerTimeoutError';
  }
}
