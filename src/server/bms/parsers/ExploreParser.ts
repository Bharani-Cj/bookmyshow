import type { MovieCard } from '@/domain/bms';
import { StateParser, type Json, type ParseContext } from './StateParser';

/**
 * Listing pages: /explore/movies-{city} (now showing) and /explore/upcoming-movies-{city}.
 * Each card's id is the movie's event group (EG…), and its link carries slug + event code.
 */
export class ExploreParser extends StateParser<MovieCard[]> {
  readonly slices = ['exploreApi'];

  constructor(private readonly section: MovieCard['section']) {
    super();
  }

  parse(state: Record<string, unknown>, _ctx: ParseContext): MovieCard[] {
    const data = this.query(state, 'exploreApi', 'getDiscoveryData-');
    const seen = new Set<string>();
    const cards: MovieCard[] = [];
    for (const listing of data?.listings ?? []) {
      for (const card of listing?.cards ?? []) {
        const m = /\/movies\/[^/]+\/([^/?#]+)\/(ET\d+)/i.exec(String(card?.ctaUrl ?? ''));
        if (!m || seen.has(m[2])) continue;
        seen.add(m[2]);
        const texts: string[] = (card.text ?? []).map((t: Json) =>
          (t?.components ?? []).map((c: Json) => c?.text ?? '').join('').trim(),
        );
        cards.push({
          groupCode: /^EG\d+$/.test(String(card.id)) ? String(card.id) : undefined,
          eventCode: m[2],
          slug: m[1],
          title: texts[0] || String(card.seoText ?? card.image?.altText ?? m[1]),
          censor: texts[1] || undefined,
          languages: (texts[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
          posterUrl: ExploreParser.cleanPoster(card.image?.url),
          section: this.section,
        });
      }
    }
    return cards;
  }

  /** Strip BookMyShow's overlay transformations (rating badge) but keep the portrait image. */
  private static cleanPoster(url?: string): string | undefined {
    if (!url) return undefined;
    const file = /\/([^/]+-portrait\.jpg)/i.exec(url)?.[1];
    return file ? `https://assets-in.bmscdn.com/discovery-catalog/events/tr:w-400,h-600/${file}` : url;
  }
}
