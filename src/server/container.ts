import { AlertComposer } from '@/domain/AlertComposer';
import { AlertService } from './alerts/AlertService';
import { BmsBrowser } from './bms/BmsBrowser';
import { BmsClient } from './bms/BmsClient';
import { AppConfig } from './config/AppConfig';
import { createDb, type Db } from './db';
import { DesktopAlarm } from './notify/DesktopAlarm';
import { WhatsAppProviderFactory } from './notify/whatsapp/providers';
import type { WhatsAppProvider } from './notify/whatsapp/WhatsAppProvider';
import { AlertRepository } from './repositories/AlertRepository';
import { ContactRepository, KeyValueRepository, VenueRepository } from './repositories/DirectoryRepository';
import { WatchRepository } from './repositories/WatchRepository';
import { CatalogService } from './services/CatalogService';
import { ContactService } from './services/ContactService';
import { SettingsService } from './services/SettingsService';
import { WatchService } from './services/WatchService';
import { WebhookService } from './services/WebhookService';
import { ProbeFactory } from './watch/probes/ProbeFactory';
import { WatchEngine } from './watch/WatchEngine';

/**
 * Composition root: builds every class once and wires dependencies.
 * Both the Next.js server and the worker get their objects from here.
 */
export class AppContainer {
  readonly config: AppConfig;
  readonly db: Db;
  readonly browser: BmsBrowser;
  readonly bms: BmsClient;
  readonly whatsapp: WhatsAppProvider;
  readonly desktop = new DesktopAlarm();
  readonly composer: AlertComposer;

  readonly repos: {
    watches: WatchRepository;
    alerts: AlertRepository;
    venues: VenueRepository;
    contacts: ContactRepository;
    kv: KeyValueRepository;
  };

  readonly settings: SettingsService;
  readonly alerts: AlertService;
  readonly engine: WatchEngine;
  readonly watches: WatchService;
  readonly catalog: CatalogService;
  readonly contacts: ContactService;
  readonly webhooks: WebhookService;

  constructor(config = new AppConfig()) {
    this.config = config;
    this.db = createDb(config.databaseUrl);
    this.browser = new BmsBrowser({ ...config.bms, idleCloseMs: 5 * 60_000, recycleAfter: 150 });
    this.bms = new BmsClient(this.browser);
    this.whatsapp = WhatsAppProviderFactory.create(config);
    this.composer = new AlertComposer(config.appUrl);

    this.repos = {
      watches: new WatchRepository(this.db),
      alerts: new AlertRepository(this.db),
      venues: new VenueRepository(this.db),
      contacts: new ContactRepository(this.db),
      kv: new KeyValueRepository(this.db),
    };
    const r = this.repos;

    this.settings = new SettingsService(r.kv, config, this.whatsapp);
    this.alerts = new AlertService(r.alerts, r.contacts, this.whatsapp, this.desktop, this.composer);
    this.engine = new WatchEngine(r.watches, r.alerts, r.venues, new ProbeFactory(this.bms), this.alerts, this.composer);
    this.watches = new WatchService(r.watches, r.alerts, r.venues, r.contacts, this.settings);
    this.catalog = new CatalogService(this.bms, r.venues, r.kv, this.settings);
    this.contacts = new ContactService(r.contacts, this.settings);
    this.webhooks = new WebhookService(this.whatsapp, this.alerts, config);
  }

  async dispose(): Promise<void> {
    this.desktop.stopAll();
    await this.browser.close();
    await this.db.$disconnect();
  }

  /**
   * One container per process. Kept on globalThis so Next.js hot reloads don't open a new DB pool
   * and Firefox each time — but replaced (old one disposed) when its class was reloaded, so edited
   * server code takes effect in dev.
   */
  static get(): AppContainer {
    const g = globalThis as unknown as { __bmsApp?: AppContainer };
    if (g.__bmsApp && !(g.__bmsApp instanceof AppContainer)) {
      const stale = g.__bmsApp as unknown as { dispose(): Promise<void> };
      g.__bmsApp = undefined;
      // let in-flight requests on the old instance finish first
      setTimeout(() => void stale.dispose().catch(() => undefined), 30_000).unref?.();
    }
    g.__bmsApp ??= new AppContainer();
    return g.__bmsApp;
  }
}

export const app = () => AppContainer.get();
