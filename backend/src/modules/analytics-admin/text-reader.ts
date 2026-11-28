/**
 * Reads one user's decrypted text from the safety layer (`safety.texts`, plan §4.2).
 *
 * STUB until the encrypted text store lands (plan §10 step 3): it always throws
 * TEXT_STORE_NOT_READY. The safety layer replaces the body with: load the row by request id,
 * decrypt with SAFETY_TEXT_KEY (key_version), write `safety.text_access_log`, return the text.
 * The caller (analytics-admin.router.ts) has already checked the role and written `audit_log`.
 */
import { AppError } from '../../middleware/error.middleware';
import type { RevealedText } from './contract';

export interface TextReadContext {
  /** The user the text must belong to (from the URL): a mismatch reads as not found. */
  uid: string;
  requestId: string;
  actorUid: string;
  reason: string;
}

export async function readSafetyText(_ctx: TextReadContext): Promise<RevealedText | null> {
  throw new AppError('TEXT_STORE_NOT_READY', 'The encrypted text store is not live yet.', 501);
}
