import type { ProviderStatusDTO, SettingsDTO, WorkerStatusDTO } from '@/domain/dto';
import { SettingsInputSchema } from '@/domain/schemas';
import type { AppConfig } from '../config/AppConfig';
import type { WhatsAppProvider } from '../notify/whatsapp/WhatsAppProvider';
import type { KeyValueRepository } from '../repositories/DirectoryRepository';

const SETTINGS_KEY = 'app.settings';
const HEARTBEAT_KEY = 'worker.heartbeat';
const HEARTBEAT_STALE_MS = 30_000;

export const DEFAULT_SETTINGS: SettingsDTO = {
  regionSlug: 'coimbatore',
  defaultVenueCode: 'BWCB',
  defaultCountryCode: '91',
  defaults: { checkEverySec: 300, repeatEverySec: 120, maxRepeats: 0 },
};

interface Heartbeat {
  at: string;
  pid: number;
  startedAt: string;
  bms?: { loads: number; blocked: number; errors: number };
}

/** App preferences (DB), provider status (env) and worker liveness. */
export class SettingsService {
  constructor(
    private readonly kv: KeyValueRepository,
    private readonly config: AppConfig,
    private readonly whatsapp: WhatsAppProvider,
  ) {}

  async get(): Promise<SettingsDTO> {
    const stored = await this.kv.getSetting<Partial<SettingsDTO>>(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...stored, defaults: { ...DEFAULT_SETTINGS.defaults, ...stored?.defaults } };
  }

  async update(input: unknown): Promise<SettingsDTO> {
    const patch = SettingsInputSchema.parse(input);
    const cur = await this.get();
    const next: SettingsDTO = {
      ...cur,
      ...(patch.regionSlug ? { regionSlug: patch.regionSlug } : {}),
      ...(patch.defaultVenueCode !== undefined ? { defaultVenueCode: patch.defaultVenueCode || null } : {}),
      ...(patch.defaultCountryCode ? { defaultCountryCode: patch.defaultCountryCode } : {}),
      defaults: { ...cur.defaults, ...patch.defaults },
    };
    await this.kv.setSetting(SETTINGS_KEY, next as unknown as object);
    return next;
  }

  provider(): ProviderStatusDTO {
    const s = this.whatsapp.status();
    return { ...s, webhookUrl: s.webhookPath ? `${this.config.appUrl}${s.webhookPath}` : undefined };
  }

  get appUrl(): string {
    return this.config.appUrl;
  }

  async beat(hb: Omit<Heartbeat, 'at'>): Promise<void> {
    await this.kv.setSetting(HEARTBEAT_KEY, { ...hb, at: new Date().toISOString() } as unknown as object);
  }

  async worker(): Promise<WorkerStatusDTO> {
    const hb = await this.kv.getSetting<Heartbeat>(HEARTBEAT_KEY);
    if (!hb) return { online: false };
    return {
      online: Date.now() - new Date(hb.at).getTime() < HEARTBEAT_STALE_MS,
      lastBeatAt: hb.at,
      pid: hb.pid,
      startedAt: hb.startedAt,
      bms: hb.bms,
    };
  }
}
