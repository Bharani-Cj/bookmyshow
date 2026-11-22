/**
 * Seeds the theatre directory with Broadway Cinemas (Coimbatore) and default settings.
 *   npm run db:seed
 */
import 'dotenv/config';
import { createDb } from '../src/server/db';

const db = createDb(process.env.DATABASE_URL ?? '');

async function main() {
  await db.venue.upsert({
    where: { code: 'BWCB' },
    create: {
      code: 'BWCB',
      name: 'Broadway Cinemas: Coimbatore',
      slug: 'broadway-cinemas-coimbatore',
      regionSlug: 'coimbatore',
      address: '96, Broadway Square, Off Avinashi Road, Civil Aerodrome Post, Coimbatore, Tamil Nadu 641014, India',
      latitude: 11.045948,
      longitude: 77.041526,
      isFavorite: true,
    },
    update: { isFavorite: true },
  });

  const existing = await db.setting.findUnique({ where: { key: 'app.settings' } });
  if (!existing) {
    await db.setting.create({
      data: {
        key: 'app.settings',
        value: {
          regionSlug: 'coimbatore',
          defaultVenueCode: 'BWCB',
          defaultCountryCode: '91',
          defaults: { checkEverySec: 300, repeatEverySec: 120, maxRepeats: 0 },
        },
      },
    });
  }
  console.log('Seeded: Broadway Cinemas (BWCB) + default settings');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
