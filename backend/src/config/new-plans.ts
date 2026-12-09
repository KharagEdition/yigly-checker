/**
 * The new plans switch (`NEW_PLANS_ENABLED`, default off): docs/billing/PAYMENTS-PLAN.md §8 and
 * domain/allowance.ts. A function, read on each request, so tests can switch it per case.
 */
import { env } from './env';

export function newPlansEnabled(): boolean {
  return env.NEW_PLANS_ENABLED === true;
}
