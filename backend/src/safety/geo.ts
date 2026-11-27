/**
 * IP address → country, region, city and network (ASN), from the DB-IP Lite databases
 * (City and ASN, CC BY 4.0, https://db-ip.com; attribution in the website's third-party
 * notices), read with the `maxmind` reader (MIT). Plan: docs/analytics/ANALYTICS-PLAN.md §4.3.
 *
 * The files are downloaded at image build time (backend/scripts/fetch-geoip.sh, run by the
 * Dockerfile) into GEOIP_DIR and never committed. No outside call per request: every lookup is
 * in memory. Missing files: every field is null and a warning is logged once; nothing fails.
 *
 * Memory (measured 2026-11-27 in the production image): City + ASN add about 137 MB; set
 * GEOIP_LOCATION=country (about 20 MB, no region or city) or off if the dyno runs short.
 */
import fs from 'fs';
import path from 'path';
import { Reader, type CityResponse, type AsnResponse } from 'maxmind';
import { env } from '../config/env';
import logger from '../utils/logger';
import { isDatacenterAsn } from './datacenter-asns';

export interface IpGeo {
  ip_country: string | null;
  ip_region: string | null;
  ip_city: string | null;
  asn: number | null;
  asn_org: string | null;
  is_datacenter: boolean | null;
}

export const EMPTY_GEO: Readonly<IpGeo> = Object.freeze({
  ip_country: null,
  ip_region: null,
  ip_city: null,
  asn: null,
  asn_org: null,
  is_datacenter: null,
});

/** Location files per GEOIP_LOCATION, best first. The City database also answers country. */
export const LOCATION_FILES: Record<'city' | 'country' | 'off', string[]> = {
  city: ['dbip-city-lite.mmdb', 'dbip-country-lite.mmdb'],
  country: ['dbip-country-lite.mmdb'],
  off: [],
};
export const ASN_FILE = 'dbip-asn-lite.mmdb';

interface Readers {
  location: Reader<CityResponse> | null;
  asn: Reader<AsnResponse> | null;
}

let readers: Readers | null = null;
let loading: Promise<Readers> | null = null;

async function openReader<T extends CityResponse | AsnResponse>(file: string): Promise<Reader<T> | null> {
  try {
    const buf = await fs.promises.readFile(file);
    return new Reader<T>(buf);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn('GeoIP database could not be read', { file: path.basename(file), err: (err as Error).message });
    }
    return null;
  }
}

/** IPv4-mapped IPv6 ("::ffff:1.2.3.4", how Node reports IPv4 on a dual-stack socket) → "1.2.3.4". */
export function normalizeIp(ip: string | undefined | null): string | null {
  if (!ip) return null;
  const v = ip.trim();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(v);
  return mapped ? mapped[1] : v || null;
}

function short(v: unknown, max = 80): string | null {
  return typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null;
}

export const geo = {
  /** Loads the databases (once). Called at boot; lookups before it finishes return nulls. */
  load(dir = env.GEOIP_DIR, mode: 'city' | 'country' | 'off' = env.GEOIP_LOCATION): Promise<Readers> {
    if (readers) return Promise.resolve(readers);
    if (!loading) {
      loading = (async () => {
        const base = path.resolve(process.cwd(), dir);
        let location: Reader<CityResponse> | null = null;
        if (mode === 'off') {
          readers = { location: null, asn: null };
          return readers;
        }
        for (const f of LOCATION_FILES[mode]) {
          location = await openReader<CityResponse>(path.join(base, f));
          if (location) break;
        }
        const asn = await openReader<AsnResponse>(path.join(base, ASN_FILE));
        if (!location || !asn) {
          logger.warn('GeoIP databases missing: IP location or network fields will be empty', {
            location: Boolean(location),
            asn: Boolean(asn),
          });
        }
        readers = { location, asn };
        return readers;
      })();
    }
    return loading;
  },

  /** Country, region, city and network of an address. Never throws; unknown = nulls. */
  lookup(rawIp: string | undefined | null): IpGeo {
    const out: IpGeo = { ...EMPTY_GEO };
    const ip = normalizeIp(rawIp);
    if (!ip || !readers) return out;
    try {
      const loc = readers.location?.get(ip);
      if (loc) {
        out.ip_country = short(loc.country?.iso_code, 2);
        out.ip_region = short(loc.subdivisions?.[0]?.names?.en);
        out.ip_city = short(loc.city?.names?.en);
      }
    } catch {
      // Not an IP address, or IPv6 on an IPv4-only database: no location.
    }
    try {
      const a = readers.asn?.get(ip);
      if (a) {
        out.asn = typeof a.autonomous_system_number === 'number' ? a.autonomous_system_number : null;
        out.asn_org = short(a.autonomous_system_organization, 120);
        out.is_datacenter = isDatacenterAsn(out.asn);
      }
    } catch {
      // as above
    }
    return out;
  },

  /** Tests: use these readers (null = not loaded). */
  _setForTests(r: { location?: Reader<CityResponse> | null; asn?: Reader<AsnResponse> | null } | null): void {
    readers = r ? { location: r.location ?? null, asn: r.asn ?? null } : null;
    loading = null;
  },
};
