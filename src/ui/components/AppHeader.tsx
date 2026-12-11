'use client';

import clsx from 'clsx';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { WorkerStatusDTO } from '@/domain/dto';
import { usePoll } from '../hooks';

const NAV = [
  { href: '/', label: 'Alerts' },
  { href: '/theatres', label: 'Theatres' },
  { href: '/settings', label: 'Settings' },
];

type Status = { worker: WorkerStatusDTO; ringing: number };

export function AppHeader({ initial }: { initial: Status }) {
  const path = usePathname();
  const { data } = usePoll<Status>(
    () =>
      fetch('/api/status', { cache: 'no-store' }).then(async (r) => {
        const j = await r.json();
        if (!r.ok || !j?.worker) throw new Error(j?.error ?? `status ${r.status}`);
        return j as Status;
      }),
    10_000,
    initial,
  );
  const online = data.worker?.online ?? false;

  return (
    <header className="bg-header text-on-header">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2" aria-label="Ticket Bell home">
          <span className="grid size-8 place-items-center rounded-full bg-on-header text-header">
            <Bell className="size-4" strokeWidth={2.5} aria-hidden />
          </span>
          <span className="display text-[26px] font-extrabold">Ticket Bell</span>
        </Link>
        <nav className="flex items-center gap-1 max-sm:hidden" aria-label="Main">
          {NAV.map((n) => {
            const active = n.href === '/' ? path === '/' || path.startsWith('/watches') : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={clsx('rounded-full px-3 py-1.5 text-sm font-medium', active ? 'bg-on-header/15 text-on-header' : 'text-on-header/70 hover:text-on-header')}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {data.ringing ? (
            <Link href="/" className="rounded-full bg-ring px-3 py-1 text-[13px] font-semibold text-on-ring">
              {data.ringing} ringing
            </Link>
          ) : null}
          <span className="flex items-center gap-2 text-[13px] text-on-header/80" title={online ? 'The worker is checking BookMyShow' : 'The worker is offline: check the worker service on Railway'}>
            <span className={clsx('size-2 rounded-full', online ? 'bg-[#4fd18b]' : 'bg-[#f08a5d]')} aria-hidden />
            {online ? 'Watching' : 'Worker offline'}
          </span>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-2 sm:hidden" aria-label="Main mobile">
        {NAV.map((n) => {
          const active = n.href === '/' ? path === '/' || path.startsWith('/watches') : path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={clsx('rounded-full px-3 py-1.5 text-sm font-medium', active ? 'bg-on-header/15' : 'text-on-header/70')}>
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
