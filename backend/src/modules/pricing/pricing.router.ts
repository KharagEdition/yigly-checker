/**
 * GET /v1/pricing?country=XX — the website's prices for a country (domain/pricing.ts, PAYMENTS-PLAN
 * §8.5) and what each plan holds in words, syllables and A4 pages (§8.3). Public and read-only: no
 * sign-in, no user data in or out, the same answer for everyone in a country.
 *
 * The country is, in order: `?country=` (the page's country picker), the CDN geo header
 * (`cf-ipcountry`, `x-country-code`), the in-memory IP database (safety/geo.ts: no outside call,
 * nothing stored), else none (middle tier). Spoofing any of them only changes the price shown: the
 * price paid is set by the card's country at checkout.
 *
 * 404 while `NEW_PLANS_ENABLED` is off, as before this route existed. Own per-IP rate limit on top of
 * the /v1 one.
 */
import { Router, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import { AppError } from '../../middleware/error.middleware';
import { newPlansEnabled } from '../../config/new-plans';
import { configRepository } from '../../repositories/config.repository';
import { normalizeCountry, pricingFor, type CountrySource } from '../../domain/pricing';
import { geo } from '../../safety/geo';
import { SharedCounterStore } from '../../utils/shared-counter';

const router = Router();

/** Per IP: the page asks once per visit and once per country change. */
export const PRICING_RATE_LIMIT_MAX = 30;

const pricingRateLimiter = rateLimit({
  windowMs: 60_000,
  store: new SharedCounterStore('pricing'),
  max: PRICING_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMIT_EXCEEDED', message: `Too many pricing requests. Limit: ${PRICING_RATE_LIMIT_MAX} per minute.`, statusCode: 429 },
  },
});

const GEO_HEADERS = ['cf-ipcountry', 'x-country-code'] as const;

export function countryOf(req: Request): { country: string | null; source: CountrySource } {
  const fromQuery = normalizeCountry(req.query.country);
  if (fromQuery) return { country: fromQuery, source: 'query' };
  for (const h of GEO_HEADERS) {
    const fromHeader = normalizeCountry(req.headers[h]);
    if (fromHeader) return { country: fromHeader, source: 'header' };
  }
  const fromIp = normalizeCountry(geo.lookup(req.ip).ip_country);
  if (fromIp) return { country: fromIp, source: 'ip' };
  return { country: null, source: 'none' };
}

router.get(
  '/',
  // Switch off: leave this router, so the app's own 404 answers exactly as before the route existed.
  (_req, _res, next) => next(newPlansEnabled() ? undefined : 'router'),
  pricingRateLimiter,
  async (req, res, next) => {
    try {
      if (req.query.country !== undefined && !normalizeCountry(req.query.country)) {
        throw new AppError('VALIDATION_ERROR', 'country must be a two-letter country code, like IN or US.', 400);
      }
      const { country, source } = countryOf(req);
      const data = pricingFor(country, source, await configRepository.getAllowance());
      // Shared caches must not hand one country's prices to another (the answer varies by header).
      res.set('Cache-Control', source === 'query' ? 'public, max-age=300' : 'private, max-age=300');
      res.set('Vary', 'cf-ipcountry, x-country-code');
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
