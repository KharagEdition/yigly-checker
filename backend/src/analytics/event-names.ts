/**
 * The fixed list of analytics events. Clients may only send names from CLIENT_EVENTS;
 * the backend emits SERVER_EVENTS itself. Keeping one list stops names drifting
 * ("signup" / "sign_up" / "SignUp") and lets the analysis chat write correct SQL.
 *
 * Naming: object_action, lowercase. Add new names here first; web and Android use the same list.
 * Never put the text a user is checking into an event.
 */

export const CLIENT_EVENTS = [
  // app and navigation
  'app_opened',
  'screen_viewed',
  'cta_clicked',
  // sign-up and profile
  'signup_started',
  'onboarding_age_selected',
  'profile_updated',
  // writing tools
  'check_requested',
  'suggestion_shown',
  'suggestion_accepted',
  'suggestion_rejected',
  'tone_selected',
  'humanize_voice_selected',
  'translate_pair_selected',
  'text_copied',
  // documents
  'document_created',
  'document_opened',
  'document_exported',
  // Android floating assistant
  'assistant_pill_shown',
  'assistant_pill_opened',
  'assistant_sheet_action',
  'assistant_permission_granted',
  // keyboards (Android and iOS)
  'keyboard_enabled',
  'keyboard_opened',
  'keyboard_action',
  // languages the user works in
  'ui_language_changed',
  'writing_language_selected',
  // plans
  'paywall_viewed',
  'plan_selected',
  'purchase_started',
  'purchase_failed',
  // website free tools
  'free_try_used',
  'free_try_limit_hit',
  // feedback (the feedback itself goes to POST /v1/feedback, which emits feedback_submitted)
  'feedback_prompt_shown',
  'feedback_opened',
  'feedback_dismissed',
  // sign-in
  'sign_in_method_selected',
  // errors the user saw
  'error_shown',
] as const;

export const SERVER_EVENTS = [
  'user_signed_up',
  'user_logged_in',
  'api_request',
  'feedback_submitted',
  'analytics_selftest',
  // refusals and failures, emitted by middleware/server-events.middleware.ts (codes only, no text)
  'word_limit_reached',
  'rate_limited',
  'blocked_request',
  'ai_failed',
] as const;

export type ClientEventName = (typeof CLIENT_EVENTS)[number];
export type ServerEventName = (typeof SERVER_EVENTS)[number];
export type EventName = ClientEventName | ServerEventName;

/** Where an event or feedback comes from. `desktop` and `extension` added in audit 2026-11-17 API-8. */
export const PLATFORMS = ['web', 'android', 'ios', 'desktop', 'extension', 'server'] as const;
export type Platform = (typeof PLATFORMS)[number];
