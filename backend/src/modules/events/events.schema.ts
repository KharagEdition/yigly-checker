import { z } from 'zod';
import { CLIENT_EVENTS, PLATFORMS } from '../../analytics/event-names';

const shortText = (max: number) => z.string().trim().min(1).max(max);

/**
 * A prop or screen value that is a name, code or id ("spelling", "bo", "QUOTA_EXCEEDED",
 * "editor/new"), never prose: ASCII letters, digits and _ . : / + -, up to 64 characters.
 * Anything else (spaces, other scripts, longer strings) could be the user's text, so it is
 * stored as null rather than rejected — one bad prop should not lose the whole batch.
 */
export const TOKEN_VALUE = /^[A-Za-z0-9_.:/+-]{1,64}$/;
const PROP_KEY = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

const tokenOrNull = z.string().max(200).transform((v) => (TOKEN_VALUE.test(v) ? v : null));

/** Event-specific fields: flat enums, ids, counts and flags only — no nested objects, no text. */
const props = z
  .record(
    z.string().regex(PROP_KEY, 'Prop names are letters, digits and _ (max 40).'),
    z.union([tokenOrNull, z.number().finite(), z.boolean(), z.null()]),
  )
  .refine((p) => Object.keys(p).length <= 20, { message: 'At most 20 props per event.' })
  .optional();

export const clientEventSchema = z
  .object({
    event: z.enum(CLIENT_EVENTS),
    /** Client clock, ISO. Clamped server-side if wildly off. */
    ts: z.string().datetime().optional(),
    /** Client-generated id so a retried batch is not counted twice. */
    eventId: z.string().uuid().optional(),
    screen: shortText(60)
      .transform((v) => (TOKEN_VALUE.test(v) ? v : undefined))
      .optional(),
    props,
  })
  .strict();

export const eventBatchSchema = z
  .object({
    /** Random id per install/browser, kept across sign-in so funnels can join up. */
    anonId: shortText(64).optional(),
    sessionId: shortText(64).optional(),
    platform: z.enum(PLATFORMS).exclude(['server']),
    appVersion: shortText(30).optional(),
    osVersion: shortText(30).optional(),
    deviceModel: shortText(60).optional(),
    locale: shortText(15).optional(),
    /** IANA time zone of the device, e.g. "Asia/Kolkata" (invalid values are ignored). */
    clientTz: shortText(64).optional(),
    events: z.array(clientEventSchema).min(1).max(50),
  })
  .strict();

export type EventBatch = z.infer<typeof eventBatchSchema>;
