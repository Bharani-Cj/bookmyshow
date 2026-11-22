'use client';

import type {
  AlertDTO,
  ContactDTO,
  DashboardDTO,
  MovieSearchDTO,
  ProviderStatusDTO,
  ResolvedMovieDTO,
  SettingsDTO,
  TheatreDTO,
  VenueDTO,
  WatchDetailDTO,
  WatchDTO,
  WorkerStatusDTO,
} from '@/domain/dto';
import type { WatchInput } from '@/domain/schemas';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** The UI's only way to talk to the application layer. */
export class ApiClient {
  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError((json as { error?: string }).error ?? `Request failed (${res.status})`, res.status, (json as { fields?: Record<string, string> }).fields);
    return json as T;
  }

  dashboard = () => this.req<DashboardDTO>('GET', '/api/dashboard');

  watch = (id: string) => this.req<WatchDetailDTO>('GET', `/api/watches/${id}`);
  createWatch = (input: WatchInput) => this.req<WatchDTO>('POST', '/api/watches', input);
  updateWatch = (id: string, input: WatchInput) => this.req<WatchDTO>('PUT', `/api/watches/${id}`, input);
  setWatchState = (id: string, state: 'ACTIVE' | 'PAUSED') => this.req<WatchDTO>('PATCH', `/api/watches/${id}`, { state });
  checkNow = (id: string) => this.req<WatchDTO>('POST', `/api/watches/${id}/check`);
  deleteWatch = (id: string) => this.req<{ ok: true }>('DELETE', `/api/watches/${id}`);

  ackAlert = (id: string) => this.req<AlertDTO>('POST', `/api/alerts/${id}/ack`);
  cancelAlert = (id: string) => this.req<AlertDTO>('POST', `/api/alerts/${id}/cancel`);
  ackToken = (token: string) => this.req<AlertDTO>('POST', `/api/ack/${token}`);

  contacts = () => this.req<ContactDTO[]>('GET', '/api/contacts');
  addContact = (c: { name: string; phone: string; isDefault?: boolean }) => this.req<ContactDTO>('POST', '/api/contacts', c);
  updateContact = (id: string, c: Partial<{ name: string; phone: string; isDefault: boolean }>) => this.req<ContactDTO>('PATCH', `/api/contacts/${id}`, c);
  deleteContact = (id: string) => this.req<{ ok: true }>('DELETE', `/api/contacts/${id}`);

  settings = () => this.req<{ settings: SettingsDTO; provider: ProviderStatusDTO; worker: WorkerStatusDTO; appUrl: string }>('GET', '/api/settings');
  saveSettings = (s: Partial<SettingsDTO>) => this.req<SettingsDTO>('PUT', '/api/settings', s);
  sendTest = (phone?: string) => this.req<{ to: string; ok: boolean; error?: string }[]>('POST', '/api/settings/test', phone ? { phone } : {});

  theatres = () => this.req<VenueDTO[]>('GET', '/api/theatres');
  findTheatres = () => this.req<VenueDTO[]>('POST', '/api/theatres');
  theatre = (code: string, date?: string, fresh = false) =>
    this.req<TheatreDTO>('GET', `/api/theatres/${code}?${new URLSearchParams({ ...(date ? { date } : {}), ...(fresh ? { fresh: '1' } : {}) })}`);
  favoriteTheatre = (code: string, isFavorite: boolean) => this.req<VenueDTO>('PATCH', `/api/theatres/${code}`, { isFavorite });

  movies = (venue?: string | null) => this.req<MovieSearchDTO>('GET', `/api/catalog/movies${venue ? `?venue=${venue}` : ''}`);
  resolve = (url: string) => this.req<{ type: 'movie'; movie: ResolvedMovieDTO } | { type: 'venue'; venue: VenueDTO }>('POST', '/api/catalog/resolve', { url });
}

export const api = new ApiClient();
