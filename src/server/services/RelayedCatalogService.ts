import type { LookupArgs } from '../lookups/CatalogLookups';
import type { LookupRelay } from '../lookups/LookupRelay';
import { CatalogService } from './CatalogService';

/**
 * CatalogService for a website that can't run a browser (Vercel). Calls that load BookMyShow
 * pages are handed to the worker, which runs them with the real CatalogService and stores the
 * answer. Calls that only read the database (listVenues, setFavorite) still run here.
 */
export class RelayedCatalogService extends CatalogService {
  constructor(
    private readonly relay: LookupRelay,
    ...deps: ConstructorParameters<typeof CatalogService>
  ) {
    super(...deps);
  }

  override theatreDay(...args: LookupArgs<'theatreDay'>) {
    return this.relay.run('theatreDay', args);
  }

  override moviesAtVenue(...args: LookupArgs<'moviesAtVenue'>) {
    return this.relay.run('moviesAtVenue', args);
  }

  override listings(...args: LookupArgs<'listings'>) {
    return this.relay.run('listings', args);
  }

  override movieSearch(...args: LookupArgs<'movieSearch'>) {
    return this.relay.run('movieSearch', args);
  }

  override movieInfo(...args: LookupArgs<'movieInfo'>) {
    return this.relay.run('movieInfo', args);
  }

  override resolveLink(...args: LookupArgs<'resolveLink'>) {
    return this.relay.run('resolveLink', args);
  }

  override refreshDirectory(...args: LookupArgs<'refreshDirectory'>) {
    return this.relay.run('refreshDirectory', args);
  }
}
