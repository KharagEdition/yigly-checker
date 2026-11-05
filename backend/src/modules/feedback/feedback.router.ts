/**
 * POST /v1/feedback — thumbs up / down on an AI result, what went wrong, and a comment;
 * or a general "Report a problem" (feature: "general").
 *
 * Sign-in is optional (website free tools). Stores one record with everything a reviewer
 * needs: input text, output text, model/provider, languages and the user's verdict —
 * in Firestore (`feedback`, the record admins review) and in BigQuery (`analytics.feedback`,
 * for analysis). Also emits a `feedback_submitted` event (without the text).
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
import type { FeedbackDoc } from '../../domain/feedback';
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

    const doc: FeedbackDoc = {
      id: feedbackRepository.newId(),
      createdAt: new Date().toISOString(),
      uid,
      anonId: dto.anonId ?? null,
      platform: dto.platform as FeedbackDoc['platform'],
      appVersion: dto.appVersion ?? null,
      screen: dto.screen ?? null,
      feature: dto.feature,
      requestId: dto.requestId ?? null,
      rating: dto.rating ?? null,
      issues: dto.issues ?? [],
      comment: dto.comment ?? null,
      inputText: dto.inputText || null,
      outputText: dto.outputText || null,
      suggestion: dto.suggestion
        ? {
            original: dto.suggestion.original ?? null,
            replacement: dto.suggestion.replacement ?? null,
            type: dto.suggestion.type ?? null,
          }
        : null,
      expectedText: dto.expectedText || null,
      suggestions: dto.suggestions
        ? dto.suggestions.map((x) => ({
            original: x.original ?? null,
            replacement: x.replacement ?? null,
            type: x.type ?? null,
            status: x.status ?? null,
          }))
        : null,
      documentId: dto.documentId ?? null,
      documentTitle: dto.documentTitle || null,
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
    };
    await feedbackRepository.create(doc);

    if (analytics.enabled()) {
      const ctx = uid ? await eventUserContext(uid) : null;
      const userId = ctx?.consent ? uid : null;
      await analytics.writeFeedback({
        feedback_id: doc.id,
        ts: doc.createdAt,
        user_id: userId,
        anon_id: doc.anonId,
        platform: doc.platform,
        app_version: doc.appVersion,
        screen: doc.screen,
        role: ctx?.role ?? null,
        tier: ctx?.tier ?? null,
        feature: doc.feature,
        request_id: doc.requestId,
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

    res.status(201).json({ success: true, data: { id: doc.id } });
  } catch (err) {
    next(err);
  }
});

export default router;
