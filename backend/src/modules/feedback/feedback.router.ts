/**
 * POST /v1/feedback — thumbs up / down on an AI result, what went wrong, and a comment;
 * or a general "Report a problem" (feature: "general").
 *
 * Sign-in is optional (website free tools). Stores one record with the verdict, the
 * model/provider and the languages — in Firestore (`feedback`, the record admins review) and
 * in BigQuery (`analytics.feedback`, for analysis). Also emits a `feedback_submitted` event
 * (without the text).
 *
 * The checked text (input, output, suggestions, expected text, document title) is kept only
 * when the user reported a problem (an issue or a comment) and their profile
 * allows it: not under 18, analytics consent on (domain/profile.ts allowsPersonalData).
 * Otherwise only the verdict and the user's own comment are kept, and Firestore and BigQuery
 * get no anon_id or request_id either. All text, the comment included, is stripped after
 * FEEDBACK_TEXT_RETENTION_DAYS (services/retention.service.ts).
 * The response says whether the text was kept (`textStored`).
 *
 * A full report on a grammar check ("Report a problem with this check") also sends
 * `suggestions` (every suggestion with accepted/dismissed/pending), `expectedText` (what the
 * user says it should be) and `documentId`/`documentTitle` so the team can trace it back.
 *
 * Body (all optional except feature, platform, and one of rating / issues / comment):
 * {
 *   "feature": "translation", "requestId": "<X-Request-ID of the result>",
 *   "rating": "down", "issues": ["wrong_translation"], "comment": "…",
 *   "inputText": "…", "outputText": "…",
 *   "sourceLanguage": "en", "targetLanguage": "bo", "model": "…", "provider": "…",
 *   "platform": "web", "anonId": "…", "appVersion": "1.4.0", "screen": "editor"
 * }
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.middleware';
import { dailyCaps, maxBodyBytes } from '../../middleware/write-caps.middleware';
import { optionalUid } from '../../utils/optional-uid';
import { analytics } from '../../analytics/analytics.service';
import { eventUserContext } from '../../analytics/user-context';
import { requestMeta } from '../../analytics/request-meta';
import { feedbackRepository } from '../../repositories/feedback.repository';
import { SharedCounterStore } from '../../utils/shared-counter';
import { profileRepository } from '../../repositories/profile.repository';
import { allowsPersonalData } from '../../domain/profile';
import { FEEDBACK_TEXT_RETENTION_DAYS, type FeedbackDoc } from '../../domain/feedback';
import { feedbackSchema, type FeedbackDto } from './feedback.schema';

const router = Router();

const feedbackLimiter = rateLimit({
  windowMs: 60_000,
  store: new SharedCounterStore('feedback'),
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too much feedback at once — try again in a minute.' } },
});

/**
 * Sign-in is optional, so cap what one address or account can store (security audit 2026-11-04,
 * BE-7). The body cap fits the apps' largest report (10k + 20k + 20k characters of Tibetan is about
 * 150 KB); the schema then keeps 5,000 characters of each text.
 */
const FEEDBACK_MAX_BODY_BYTES = 160 * 1024;
const feedbackDailyCaps = dailyCaps({
  name: 'feedback',
  perIp: 200,
  perUser: 100,
  global: 10_000,
  code: 'RATE_LIMITED',
  message: 'Too much feedback today — please try again tomorrow.',
});

router.post('/', maxBodyBytes(FEEDBACK_MAX_BODY_BYTES), feedbackLimiter, validate(feedbackSchema), feedbackDailyCaps, async (req, res, next) => {
  try {
    const dto = req.body as FeedbackDto;
    const uid = optionalUid(req) ?? null;

    // Prefer the server's record of the request (which model really answered), but only
    // for the same user — someone else's request id must not lend its metadata.
    const known = dto.requestId ? requestMeta.get(dto.requestId) : undefined;
    const server = known && (known.uid === null || known.uid === uid) ? known : undefined;

    // A bare thumbs up or down is a verdict, not a report: it never carries text. A report
    // (issues or a comment, sent from the sheet that shows the notice) carries text only for a
    // signed-in user whose profile allows it (signed out = age unknown).
    const isReport = Boolean(dto.comment) || (dto.issues?.length ?? 0) > 0;
    const personal = uid ? allowsPersonalData(await profileRepository.get(uid)) : false;
    const keepText = isReport && personal;
    const text = <T>(v: T): T | null => (keepText ? v : null);

    const now = new Date();
    const doc: FeedbackDoc = {
      id: feedbackRepository.newId(),
      createdAt: now.toISOString(),
      uid,
      anonId: personal ? (dto.anonId ?? null) : null,
      platform: dto.platform as FeedbackDoc['platform'],
      appVersion: dto.appVersion ?? null,
      screen: dto.screen ?? null,
      feature: dto.feature,
      requestId: dto.requestId ?? null,
      rating: dto.rating ?? null,
      issues: dto.issues ?? [],
      // The comment is the user's own message to us, typed into the feedback form: always kept.
      comment: dto.comment ?? null,
      inputText: text(dto.inputText || null),
      outputText: text(dto.outputText || null),
      suggestion: keepText && dto.suggestion
        ? {
            original: dto.suggestion.original ?? null,
            replacement: dto.suggestion.replacement ?? null,
            type: dto.suggestion.type ?? null,
          }
        : null,
      expectedText: text(dto.expectedText || null),
      suggestions: keepText && dto.suggestions
        ? dto.suggestions.map((x) => ({
            original: x.original ?? null,
            replacement: x.replacement ?? null,
            type: x.type ?? null,
            status: x.status ?? null,
          }))
        : null,
      documentId: dto.documentId ?? null,
      documentTitle: text(dto.documentTitle || null),
      model: server?.model ?? dto.model ?? null,
      provider: server?.provider ?? dto.provider ?? null,
      language: server?.language ?? dto.language ?? null,
      sourceLanguage: server?.sourceLanguage ?? dto.sourceLanguage ?? null,
      targetLanguage: server?.targetLanguage ?? dto.targetLanguage ?? null,
      tone: server?.tone ?? dto.tone ?? null,
      voice: server?.voice ?? dto.voice ?? null,
      status: 'new',
      reviewNote: null,
      reviewedAt: null,
      textExpiresAt: keepText || dto.comment ? new Date(now.getTime() + FEEDBACK_TEXT_RETENTION_DAYS * 86_400_000).toISOString() : null,
    };
    await feedbackRepository.create(doc);

    if (analytics.enabled()) {
      const ctx = uid ? await eventUserContext(uid) : null;
      const userId = ctx?.consent ? uid : null;
      await analytics.writeFeedback({
        feedback_id: doc.id,
        ts: doc.createdAt,
        user_id: userId,
        anon_id: personal ? doc.anonId : null,
        platform: doc.platform,
        app_version: doc.appVersion,
        screen: doc.screen,
        role: ctx?.role ?? null,
        tier: ctx?.tier ?? null,
        feature: doc.feature,
        request_id: personal ? doc.requestId : null,
        rating: doc.rating,
        issues: doc.issues,
        comment: doc.comment,
        input_text: doc.inputText,
        output_text: doc.outputText,
        suggestion_original: doc.suggestion?.original ?? null,
        suggestion_replacement: doc.suggestion?.replacement ?? null,
        suggestion_type: doc.suggestion?.type ?? null,
        expected_text: doc.expectedText,
        suggestions: doc.suggestions ? JSON.stringify(doc.suggestions) : null,
        document_id: doc.documentId,
        document_title: doc.documentTitle,
        model: doc.model,
        provider: doc.provider,
        meta_source: server ? 'server' : 'client',
        language: doc.language,
        source_language: doc.sourceLanguage,
        target_language: doc.targetLanguage,
        tone: doc.tone,
        voice: doc.voice,
      });
      analytics.track({
        event: 'feedback_submitted',
        source: 'server',
        consent: personal,
        user_id: userId,
        anon_id: doc.anonId,
        platform: doc.platform,
        app_version: doc.appVersion,
        screen: doc.screen,
        role: ctx?.role ?? null,
        tier: ctx?.tier ?? null,
        group_id: ctx?.group_id ?? null,
        age_group: ctx?.age_group ?? null,
        country: ctx?.country ?? null,
        request_id: doc.requestId,
        props: {
          feedback_id: doc.id,
          feature: doc.feature,
          rating: doc.rating,
          issues: doc.issues.join(',') || null,
          has_comment: Boolean(doc.comment),
          has_expected: Boolean(doc.expectedText),
          suggestion_count: doc.suggestions?.length ?? null,
          has_document: Boolean(doc.documentId),
          model: doc.model,
          provider: doc.provider,
          language: doc.language,
          source_language: doc.sourceLanguage,
          target_language: doc.targetLanguage,
        },
      });
    }

    res.status(201).json({ success: true, data: { id: doc.id, textStored: keepText } });
  } catch (err) {
    next(err);
  }
});

export default router;
