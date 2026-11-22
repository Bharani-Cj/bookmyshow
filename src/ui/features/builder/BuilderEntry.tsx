'use client';

import { useMemo } from 'react';
import type { ContactDTO, SettingsDTO, VenueDTO, WatchDTO } from '@/domain/dto';
import { WATCH_KINDS, type WatchKindId } from '@/domain/watch';
import { AlertBuilder } from './AlertBuilder';
import { AlertDraft } from './AlertDraft';

export interface Prefill {
  kind?: string;
  venue?: string;
  format?: string;
  date?: string;
  title?: string;
  group?: string;
  slug?: string;
  event?: string;
  poster?: string;
}

/** Builds the (non-serialisable) draft on the client from plain props. */
export function BuilderEntry(props: {
  settings: SettingsDTO;
  venues: VenueDTO[];
  contacts: ContactDTO[];
  appUrl: string;
  canReply: boolean;
  watch?: WatchDTO;
  prefill?: Prefill;
}) {
  const initial = useMemo(() => {
    if (props.watch) return AlertDraft.fromWatch(props.watch);
    const p = props.prefill ?? {};
    const venueCode = p.venue ?? props.settings.defaultVenueCode;
    const v = props.venues.find((x) => x.code === venueCode) ?? null;
    let d = AlertDraft.blank(props.settings, v ? { code: v.code, name: v.name, slug: v.slug } : null, props.contacts);
    if (p.kind && (WATCH_KINDS as readonly string[]).includes(p.kind)) d = d.with({ kind: p.kind as WatchKindId });
    if (p.format) d = d.with({ formats: p.format.split(',').filter(Boolean) });
    if (p.date && /^\d{8}$/.test(p.date)) d = d.with({ dates: [p.date] });
    if (p.title)
      d = d.with({
        movie: {
          title: p.title,
          groupCode: p.group,
          slug: p.slug,
          eventCode: p.event,
          posterUrl: p.poster,
          languages: [],
          variants: p.event ? [{ eventCode: p.event }] : [],
          dates: [],
          formats: [],
          hasMoviePage: Boolean(p.slug && p.event),
        },
      });
    return d;
  }, [props.watch, props.prefill, props.settings, props.venues, props.contacts]);

  return <AlertBuilder initial={initial} settings={props.settings} venues={props.venues} contacts={props.contacts} appUrl={props.appUrl} canReply={props.canReply} editId={props.watch?.id} />;
}
