'use client';

import clsx from 'clsx';
import Link from 'next/link';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'onRing';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-2 disabled:bg-ink-3',
  secondary: 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-paper',
  ghost: 'text-ink-2 hover:text-ink hover:bg-ink/5',
  danger: 'text-ring hover:bg-ring/10',
  onRing: 'bg-on-ring text-ring-deep hover:bg-white/90 shadow-[0_2px_0_var(--ring-deep)]',
};

const SIZE = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-5 text-base gap-2' };

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  busy,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZE; busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        VARIANT[variant],
        SIZE[size],
        className,
      )}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant = 'secondary',
  size = 'md',
  className,
  children,
  external,
}: {
  href: string;
  variant?: Variant;
  size?: keyof typeof SIZE;
  className?: string;
  children: ReactNode;
  external?: boolean;
}) {
  const cls = clsx('inline-flex shrink-0 items-center justify-center rounded-full font-medium transition-colors', VARIANT[variant], SIZE[size], className);
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={clsx('inline-block size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent', className)} />;
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {error ? <p className="text-[13px] text-ring">{error}</p> : hint ? <p className="text-[13px] text-ink-3">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={clsx(
        'h-10 w-full rounded-lg bg-surface px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] placeholder:text-ink-3 focus:shadow-[inset_0_0_0_2px_var(--focus)] focus:outline-none',
        className,
      )}
    />
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...rest}
      className={clsx('h-10 w-full rounded-lg bg-surface px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] focus:shadow-[inset_0_0_0_2px_var(--focus)] focus:outline-none', className)}
    >
      {children}
    </select>
  );
}

/** Toggleable chip (formats, days, categories). */
export function Chip({ on, onClick, children, title, tone }: { on: boolean; onClick: () => void; children: ReactNode; title?: string; tone?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={clsx(
        'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors',
        on ? 'bg-ink text-paper' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:text-ink',
      )}
      style={on && tone ? { background: tone, color: 'var(--ink)' } : undefined}
    >
      {children}
    </button>
  );
}

/** One-of-N choice rendered as a row of segments. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-[20px] bg-surface p-1 shadow-[inset_0_0_0_1px_var(--line-strong)]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={clsx('h-8 rounded-full px-3 text-[13px] font-medium transition-colors', o.value === value ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-10 rounded-full bg-line-strong transition-colors peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-focus" />
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-surface shadow transition-transform peer-checked:translate-x-4" />
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-medium text-ink">{label}</span>
        {hint ? <span className="text-[13px] text-ink-3">{hint}</span> : null}
      </span>
    </label>
  );
}

export function Notice({ tone = 'info', children, action }: { tone?: 'info' | 'warn' | 'bad'; children: ReactNode; action?: ReactNode }) {
  return (
    <div
      className={clsx(
        'flex flex-col gap-3 rounded-xl px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
        tone === 'info' && 'bg-stub-date text-ink',
        tone === 'warn' && 'bg-stub-open text-ink',
        tone === 'bad' && 'bg-ring/10 text-ink shadow-[inset_0_0_0_1px_var(--ring)]',
      )}
    >
      <div className="min-w-0">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Section({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-4">
        <h2 className="display text-[28px] font-bold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
