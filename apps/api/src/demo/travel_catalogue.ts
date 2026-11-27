import { IDatabase } from '../db/database';
import { KnowledgeRepository } from '../repositories';

/**
 * SAMPLE travel packages for the demo business.
 *
 * Prices and inclusions are illustrative placeholders, not real offers.
 * Replace them with the agency's actual packages (Knowledge Hub > upload)
 * before using this with real customers.
 */
export const SAMPLE_TRAVEL_PACKAGES: Array<{
  id: string;
  name: string;
  destination: string;
  pricePerPerson: number;
  description: string;
  keywords: string;
}> = [
  {
    id: 'pkg_bali_family',
    name: 'Bali Family Escape (6N/7D)',
    destination: 'Bali',
    pricePerPerson: 58000,
    description: '4-star stays in Ubud and Seminyak, daily breakfast, airport transfers and a Nusa Penida day tour.',
    keywords: 'bali indonesia ubud seminyak family beach',
  },
  {
    id: 'pkg_dubai',
    name: 'Dubai City & Desert (4N/5D)',
    destination: 'Dubai',
    pricePerPerson: 52000,
    description: '4-star hotel, desert safari with BBQ dinner, Dubai Marina cruise and a city tour. Visa assistance available.',
    keywords: 'dubai uae desert safari marina abu dhabi',
  },
  {
    id: 'pkg_thailand',
    name: 'Thailand Phuket & Krabi (5N/6D)',
    destination: 'Thailand',
    pricePerPerson: 46000,
    description: 'Beach resorts in Phuket and Krabi, Phi Phi island tour, breakfast and all transfers.',
    keywords: 'thailand phuket krabi bangkok phi phi beach',
  },
  {
    id: 'pkg_maldives_honeymoon',
    name: 'Maldives Honeymoon Water Villa (4N/5D)',
    destination: 'Maldives',
    pricePerPerson: 135000,
    description: 'Water villa, half board, speedboat transfers and a candle-light dinner.',
    keywords: 'maldives honeymoon water villa couple island',
  },
  {
    id: 'pkg_kerala',
    name: 'Kerala Backwaters & Hills (5N/6D)',
    destination: 'Kerala',
    pricePerPerson: 24000,
    description: 'Munnar tea hills, Thekkady, an Alleppey houseboat night, private car and breakfast.',
    keywords: 'kerala munnar alleppey alappuzha houseboat backwaters',
  },
  {
    id: 'pkg_kashmir',
    name: 'Kashmir Paradise (5N/6D)',
    destination: 'Kashmir',
    pricePerPerson: 27000,
    description: 'Srinagar houseboat, Gulmarg and Pahalgam, Shikara ride, private car and breakfast.',
    keywords: 'kashmir srinagar gulmarg pahalgam houseboat shikara',
  },
  {
    id: 'pkg_europe',
    name: 'Europe Highlights: Paris & Switzerland (9N/10D)',
    destination: 'Europe',
    pricePerPerson: 195000,
    description: 'Paris, Lucerne and Interlaken with Mt Titlis, Eurail passes, 3-star hotels and breakfast. Visa guidance included.',
    keywords: 'europe paris switzerland swiss lucerne interlaken titlis',
  },
];

export async function seedTravelCatalogue(db: IDatabase, tenantId: string): Promise<number> {
  const repo = new KnowledgeRepository(db);
  for (const p of SAMPLE_TRAVEL_PACKAGES) {
    await repo.createDocument({
      tenant_id: tenantId,
      title: p.name,
      category: 'travel_package',
      verification_status: 'verified',
      raw_content: `${p.name}\nDestination: ${p.destination}\nPrice per person: INR ${p.pricePerPerson}\n${p.description}\nKeywords: ${p.keywords}\nSAMPLE PACKAGE: illustrative price, replace with the agency's real offer.`,
      metadata: {
        product_id: p.id,
        product_name: p.name,
        description: p.description,
        price: p.pricePerPerson,
        currency: 'INR',
        in_stock: true,
        sample: true,
      },
    });
  }
  return SAMPLE_TRAVEL_PACKAGES.length;
}
