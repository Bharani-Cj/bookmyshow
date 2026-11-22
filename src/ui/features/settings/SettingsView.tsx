'use client';

import clsx from 'clsx';
import { Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ContactDTO, ProviderStatusDTO, SettingsDTO, WorkerStatusDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import { api, ApiError } from '../../api';
import { Button, Field, Input, Notice, Segmented, Toggle } from '../../components/ui';
import { Fmt } from '../../format';
import { useAction } from '../../hooks';

export function SettingsView(props: { settings: SettingsDTO; contacts: ContactDTO[]; worker: WorkerStatusDTO; provider: ProviderStatusDTO; appUrl: string }) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-8 sm:px-6">
      <h1 className="display text-[44px] font-extrabold sm:text-[60px]">Settings</h1>
      <WhatsAppSection provider={props.provider} appUrl={props.appUrl} hasContacts={props.contacts.length > 0} />
      <Recipients initial={props.contacts} />
      <Defaults initial={props.settings} />
      <WorkerSection worker={props.worker} />
    </main>
  );
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-4">
      <h2 className="display text-[32px] font-bold">{title}</h2>
      {children}
    </section>
  );
}

const GUIDES: Record<string, { title: string; blurb: string; steps: ReactNode[] }> = {
  meta: {
    title: 'WhatsApp Cloud API (Meta)',
    blurb: 'Official. Replying OK or tapping “Got it” stops alerts.',
    steps: [
      <>Create an app at developers.facebook.com, add the WhatsApp product, and note the <b>phone number ID</b> and a <b>permanent access token</b> (System User).</>,
      <>Add your own number as a recipient in the WhatsApp “API Setup” page.</>,
      <>Set <code>WHATSAPP_PROVIDER=meta</code>, <code>META_WA_TOKEN</code>, <code>META_WA_PHONE_NUMBER_ID</code> and a <code>META_WA_VERIFY_TOKEN</code> of your choice in <code>.env</code>, then restart.</>,
      <>Webhook: point it at the URL below (must be public — use a tunnel like <code>cloudflared tunnel --url http://localhost:3000</code> and set <code>APP_URL</code>), subscribe to <b>messages</b>.</>,
      <>Messages without a template only deliver within 24 h of your last message to the business number. For reliable alerts, create a Utility template with one body variable and set <code>META_WA_TEMPLATE</code>.</>,
    ],
  },
  twilio: {
    title: 'Twilio WhatsApp',
    blurb: 'Quickest to try with the free sandbox. Replies stop alerts.',
    steps: [
      <>In the Twilio console open Messaging → Try it out → WhatsApp sandbox and send the join code from your phone.</>,
      <>Set <code>WHATSAPP_PROVIDER=twilio</code>, <code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code> and <code>TWILIO_WHATSAPP_FROM</code> in <code>.env</code>, then restart.</>,
      <>Set “When a message comes in” to the webhook URL below (public URL needed; set <code>APP_URL</code> to it).</>,
    ],
  },
  callmebot: {
    title: 'CallMeBot',
    blurb: 'Free, messages only your own number, no replies.',
    steps: [
      <>Follow the WhatsApp steps on callmebot.com: message their bot from your phone to get an API key.</>,
      <>Set <code>WHATSAPP_PROVIDER=callmebot</code> and <code>CALLMEBOT_APIKEY</code> in <code>.env</code>, then restart.</>,
      <>Replies aren&apos;t received, so stop alerts with the link in the message. Set <code>APP_URL</code> to an address your phone can open (your Mac&apos;s LAN IP, e.g. http://192.168.1.20:3000).</>,
    ],
  },
};

function WhatsAppSection({ provider, appUrl, hasContacts }: { provider: ProviderStatusDTO; appUrl: string; hasContacts: boolean }) {
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState<{ to: string; ok: boolean; error?: string }[] | null>(null);
  const { pending, run, error } = useAction();
  const [open, setOpen] = useState<string | null>(provider.id === 'console' ? null : provider.id);
  const localUrl = /localhost|127\.0\.0\.1/.test(appUrl);

  return (
    <Block id="whatsapp" title="WhatsApp">
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-[0_0_0_1px_var(--line)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className={clsx('size-2.5 rounded-full', provider.configured && provider.id !== 'console' ? 'bg-avail' : provider.id === 'console' ? 'bg-fast' : 'bg-ring')} aria-hidden />
          <p className="font-semibold">{provider.label}</p>
          <span className="text-sm text-ink-3">{provider.configured ? (provider.id === 'console' ? 'dry run' : 'connected') : `missing ${provider.missing.join(', ')}`}</span>
        </div>
        {provider.notes.map((n) => (
          <p key={n} className="text-sm text-ink-2">
            {n}
          </p>
        ))}
        {provider.webhookUrl ? (
          <p className="text-sm text-ink-2">
            Webhook for replies: <code className="break-all rounded bg-ink/8 px-1">{provider.webhookUrl}</code>
            {localUrl ? <span className="text-full"> (localhost isn&apos;t reachable by {provider.label.split(' ')[0]} — set APP_URL to a public URL)</span> : null}
          </p>
        ) : null}
        <p className="text-sm text-ink-2">
          Acknowledge links point at <code className="rounded bg-ink/8 px-1">{appUrl}/ack/…</code>
          {localUrl ? ' — only works on this computer. Set APP_URL to your LAN IP or a tunnel so your phone can open it.' : ''}
        </p>
        <form
          className="flex flex-col gap-2 pt-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void run('test', async () => setResult(await api.sendTest(phone || undefined)));
          }}
        >
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={hasContacts ? 'Default numbers, or type one' : 'WhatsApp number'} aria-label="Test number" inputMode="tel" />
          <Button type="submit" variant="primary" busy={pending === 'test'}>
            Send test message
          </Button>
        </form>
        {error ? <p className="text-sm text-ring">{error}</p> : null}
        {result?.map((r) => (
          <p key={r.to} className={clsx('text-sm', r.ok ? 'text-avail' : 'text-ring')}>
            {r.to}: {r.ok ? (provider.id === 'console' ? 'printed in the worker log' : 'sent') : r.error}
          </p>
        ))}
      </div>

      <div className="flex flex-col divide-y divide-line">
        {Object.entries(GUIDES).map(([id, g]) => (
          <div key={id} className="py-3">
            <button type="button" className="flex w-full items-center justify-between text-left font-medium" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
              <span>
                <span className="block">{g.title}</span>
                <span className="block text-[13px] font-normal text-ink-3">{g.blurb}</span>
              </span>
              <span className="text-sm text-ink-3">{provider.id === id ? 'in use' : open === id ? 'hide' : 'how to set up'}</span>
            </button>
            {open === id ? (
              <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm text-ink-2 [&_code]:rounded [&_code]:bg-ink/8 [&_code]:px-1">
                {g.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            ) : null}
          </div>
        ))}
      </div>
    </Block>
  );
}

function Recipients({ initial }: { initial: ContactDTO[] }) {
  const [list, setList] = useState(initial);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { pending, run } = useAction();

  const add = () =>
    run('add', async () => {
      setFieldError(null);
      try {
        const c = await api.addContact({ name: name.trim() || 'Me', phone, isDefault: true });
        setList((l) => [...l, c]);
        setName('');
        setPhone('');
      } catch (e) {
        setFieldError(e instanceof ApiError ? (e.fields.phone ?? e.message) : String(e));
      }
    });

  return (
    <Block id="recipients" title="Who gets the WhatsApp">
      <p className="text-sm text-ink-2">Default numbers get every alert that doesn&apos;t pick its own recipients.</p>
      {list.length ? (
        <ul className="flex flex-col divide-y divide-line rounded-2xl bg-surface px-4 shadow-[0_0_0_1px_var(--line)]">
          {list.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-ink-3">{Phone.pretty(c.phone)}</p>
              </div>
              <Toggle
                checked={c.isDefault}
                label="Default"
                onChange={async (isDefault) => {
                  const next = await api.updateContact(c.id, { isDefault });
                  setList((l) => l.map((x) => (x.id === c.id ? next : x)));
                }}
              />
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${c.name}`}
                busy={pending === c.id}
                onClick={() =>
                  run(c.id, async () => {
                    await api.deleteContact(c.id);
                    setList((l) => l.filter((x) => x.id !== c.id));
                  })
                }
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <Notice tone="warn">No numbers yet — alerts have nowhere to go.</Notice>
      )}
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" className="sm:w-44" />
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="WhatsApp number, e.g. 98765 43210" aria-label="WhatsApp number" inputMode="tel" required />
        <Button type="submit" variant="primary" busy={pending === 'add'}>
          Add number
        </Button>
      </form>
      {fieldError ? <p className="text-sm text-ring">{fieldError}</p> : null}
    </Block>
  );
}

function Defaults({ initial }: { initial: SettingsDTO }) {
  const [s, setS] = useState(initial);
  const [saved, setSaved] = useState(false);
  const { pending, run, error } = useAction();
  const save = (next: SettingsDTO) => {
    setS(next);
    setSaved(false);
    void run('save', async () => {
      setS(await api.saveSettings(next));
      setSaved(true);
    });
  };
  return (
    <Block id="defaults" title="Defaults for new alerts">
      <div className="flex flex-col gap-6">
        <Field label="Check BookMyShow every">
          <Segmented label="Check every" value={s.defaults.checkEverySec} options={[60, 120, 300, 600, 900].map((v) => ({ value: v, label: `${v / 60} min` }))} onChange={(checkEverySec) => save({ ...s, defaults: { ...s.defaults, checkEverySec } })} />
        </Field>
        <Field label="Repeat the WhatsApp every">
          <Segmented label="Repeat every" value={s.defaults.repeatEverySec} options={[30, 60, 120, 300].map((v) => ({ value: v, label: v < 60 ? `${v} s` : `${v / 60} min` }))} onChange={(repeatEverySec) => save({ ...s, defaults: { ...s.defaults, repeatEverySec } })} />
        </Field>
        <Field label="Keep repeating">
          <Segmented label="Keep repeating" value={s.defaults.maxRepeats} options={[{ value: 0, label: 'Until I reply OK' }, { value: 15, label: '15 times' }, { value: 30, label: '30 times' }]} onChange={(maxRepeats) => save({ ...s, defaults: { ...s.defaults, maxRepeats } })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City" hint="The city part of BookMyShow links, e.g. coimbatore, chennai, bengaluru.">
            <Input defaultValue={s.regionSlug} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.regionSlug && save({ ...s, regionSlug: e.target.value.trim().toLowerCase() })} />
          </Field>
          <Field label="Country code for numbers" hint="Used when a number is typed without +.">
            <Input defaultValue={s.defaultCountryCode} inputMode="numeric" onBlur={(e) => /^\d{1,3}$/.test(e.target.value) && e.target.value !== s.defaultCountryCode && save({ ...s, defaultCountryCode: e.target.value })} />
          </Field>
        </div>
        <p className="text-sm text-ink-3">{pending === 'save' ? 'Saving…' : saved ? 'Saved.' : error ? <span className="text-ring">{error}</span> : 'Changes save automatically.'}</p>
      </div>
    </Block>
  );
}

function WorkerSection({ worker }: { worker: WorkerStatusDTO }) {
  return (
    <Block id="worker" title="Worker">
      <p className="text-sm text-ink-2" suppressHydrationWarning>
        {worker.online ? (
          <>
            Running (pid {worker.pid}), last heartbeat {Fmt.ago(worker.lastBeatAt)}. Since start it loaded {worker.bms?.loads ?? 0} BookMyShow pages, was blocked {worker.bms?.blocked ?? 0} times and had {worker.bms?.errors ?? 0} errors.
          </>
        ) : (
          <>
            Not running{worker.lastBeatAt ? ` (last seen ${Fmt.ago(worker.lastBeatAt)})` : ''}. Nothing is checked and no reminders go out until it is. Start it with <code className="rounded bg-ink/8 px-1">npm run dev</code> or <code className="rounded bg-ink/8 px-1">npm run worker</code>.
          </>
        )}
      </p>
    </Block>
  );
}
