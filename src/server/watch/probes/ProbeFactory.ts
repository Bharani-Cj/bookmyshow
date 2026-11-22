import type { WatchSpec } from '@/domain/watch';
import type { BmsClient } from '../../bms/BmsClient';
import type { WatchCondition } from '../conditions/WatchCondition';
import { CityProbe } from './CityProbe';
import { VenueProbe } from './VenueProbe';
import type { WatchProbe } from './WatchProbe';

export class ProbeFactory {
  constructor(
    private readonly bms: BmsClient,
    private readonly maxDays = 10,
  ) {}

  for(spec: WatchSpec, condition: WatchCondition): WatchProbe {
    const opts = { stopEarly: condition.stopEarly, maxDays: this.maxDays };
    if (spec.venue) return new VenueProbe(this.bms, opts);
    if (!spec.movie) throw new Error('A watch needs a theatre, a movie, or both');
    return new CityProbe(this.bms, opts);
  }
}
