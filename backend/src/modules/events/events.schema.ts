import { z } from 'zod';
import { CLIENT_EVENTS, PLATFORMS } from '../../analytics/event-names';

const shortText = (max: number) => z.string().trim().min(1).max(max);

/** Event-specific fields: flat values only, small, no nested objects (keeps SQL simple). */
const props = z
  .record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean(), z.null()]))
  .refine((p) => Object.keys(p).length <= 20, { message: 'At most 20 props per event.' })
  .optional();

export const clientEventSchema = z
  .object({
    event: z.enum(CLIENT_EVENTS),
    /** Client clock, ISO. Clamped server-side if wildly off. */
    ts: z.string().datetime().optional(),
    /** Client-generated id so a retried batch is not counted twice. */
    eventId: z.string().uuid().optional(),
    screen: shortText(60).optional(),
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
    events: z.array(clientEventSchema).min(1).max(50),
  })
  .strict();

export type EventBatch = z.infer<typeof eventBatchSchema>;
