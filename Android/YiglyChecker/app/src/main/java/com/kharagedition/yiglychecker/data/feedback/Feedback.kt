package com.kharagedition.yiglychecker.data.feedback

import com.google.gson.annotations.SerializedName
import com.kharagedition.yiglychecker.data.analytics.EventBatch

/** What the feedback is about (`feature` in `POST /v1/feedback`). `GENERAL` = the app, not one result. */
enum class FeedbackFeature(val api: String) {
    GRAMMAR("grammar"),
    TONE("tone"),
    HUMANIZE("humanize"),
    TRANSLATION("translation"),
    CONTENT("content"),
    /** Reply (A1): the replies to a message the user received. */
    REPLY("reply"),
    /** Summary, Continue, Explain, Honorific (A2), and My assistants: the action goes in `variant`. */
    ASSIST("assist"),
    KEYBOARD("keyboard"),
    GENERAL("general");

    /** The issue chips offered for this feature, in order (docs/design/FEEDBACK-AND-TRACKING.md, 1.3). */
    val issues: List<FeedbackIssue>
        get() = FeedbackIssue.entries.filter { this in it.features }
}

/** The "What went wrong?" chips (`issues[]`). */
enum class FeedbackIssue(val api: String, val features: Set<FeedbackFeature>) {
    WRONG_CORRECTION("wrong_correction", setOf(FeedbackFeature.GRAMMAR)),
    MISSED_ERROR("missed_error", setOf(FeedbackFeature.GRAMMAR)),
    WRONG_TRANSLATION("wrong_translation", setOf(FeedbackFeature.TRANSLATION)),
    CHANGED_MEANING("changed_meaning", FeedbackFeatures.CHECK_AND_REWRITE),
    UNNATURAL("unnatural", FeedbackFeatures.WRITING),
    BAD_TIBETAN("bad_tibetan", FeedbackFeatures.CHECK_AND_REWRITE + FeedbackFeature.CONTENT + FeedbackFeature.REPLY + FeedbackFeature.ASSIST),
    WRONG_LANGUAGE("wrong_language", FeedbackFeatures.WRITING),
    TOO_SLOW("too_slow", FeedbackFeature.entries.toSet()),
    OFFENSIVE("offensive", FeedbackFeatures.WRITING),
    APP_BUG("app_bug", FeedbackFeatures.APP),
    OTHER("other", FeedbackFeature.entries.toSet())
}

private object FeedbackFeatures {
    val CHECK_AND_REWRITE = setOf(FeedbackFeature.GRAMMAR, FeedbackFeature.TONE, FeedbackFeature.HUMANIZE, FeedbackFeature.TRANSLATION)
    val WRITING = setOf(FeedbackFeature.TONE, FeedbackFeature.HUMANIZE, FeedbackFeature.TRANSLATION, FeedbackFeature.CONTENT, FeedbackFeature.REPLY, FeedbackFeature.ASSIST)
    val APP = setOf(FeedbackFeature.KEYBOARD, FeedbackFeature.GENERAL)
}

enum class FeedbackRating(val api: String) { UP("up"), DOWN("down") }

/** One grammar suggestion the user said is wrong ("Wrong suggestion?"). */
data class SuggestionRef(
    @SerializedName("original") val original: String,
    @SerializedName("replacement") val replacement: String,
    @SerializedName("type") val type: String
)

/** What the user did with a suggestion of a check (`suggestions[].status`, 1.5). */
enum class SuggestionStatus(val api: String) {
    /** Still shown. */
    PENDING("pending"),
    ACCEPTED("accepted"),
    DISMISSED("dismissed")
}

/** One suggestion of the check being reported, with what the user did with it. */
data class SuggestionReport(
    @SerializedName("original") val original: String,
    @SerializedName("replacement") val replacement: String,
    @SerializedName("type") val type: String,
    @SerializedName("status") val status: String
) {
    constructor(original: String, replacement: String, type: String, status: SuggestionStatus) :
        this(original, replacement, type, status.api)
}

/** The saved document the text belongs to (`documentId` / `documentTitle`). */
data class DocumentRef(val id: String, val title: String?)

/**
 * The AI result feedback is about: what was sent, what came back, and how. Built by the screen
 * that shows the result; [requestId] is the `X-Request-ID` of that AI call.
 */
data class FeedbackTarget(
    val feature: FeedbackFeature,
    val screen: String,
    val requestId: String? = null,
    val inputText: String? = null,
    val outputText: String? = null,
    val model: String? = null,
    val provider: String? = null,
    val language: String? = null,
    val sourceLanguage: String? = null,
    val targetLanguage: String? = null,
    val tone: String? = null,
    val voice: String? = null,
    val suggestion: SuggestionRef? = null,
    /** The saved document the text belongs to, when editing one. */
    val document: DocumentRef? = null,
    /** Full check report: every suggestion of the check and what the user did with it. */
    val suggestions: List<SuggestionReport>? = null,
    /** Tells apart several results of one call (the three Rewrite versions). Not sent. */
    val variant: String? = null,
    /** [FeedbackFeature.ASSIST] only: which action (summary, continue, ...); sent as `variant`. */
    val assistAction: String? = null
) {
    /** Identifies the result, so its thumbs stay filled once sent. */
    val key: String
        get() = listOf(
            feature.api,
            requestId ?: outputText?.hashCode()?.toString().orEmpty(),
            variant.orEmpty(),
            suggestion?.let { "${it.original}→${it.replacement}" }.orEmpty()
        ).joinToString("|")
}

/** The body of `POST /v1/feedback`. Nulls are left out of the JSON. */
data class FeedbackRequest(
    @SerializedName("feature") val feature: String,
    @SerializedName("requestId") val requestId: String? = null,
    @SerializedName("rating") val rating: String? = null,
    @SerializedName("issues") val issues: List<String>? = null,
    @SerializedName("comment") val comment: String? = null,
    @SerializedName("inputText") val inputText: String? = null,
    @SerializedName("outputText") val outputText: String? = null,
    @SerializedName("suggestion") val suggestion: SuggestionRef? = null,
    @SerializedName("expectedText") val expectedText: String? = null,
    @SerializedName("suggestions") val suggestions: List<SuggestionReport>? = null,
    @SerializedName("documentId") val documentId: String? = null,
    @SerializedName("documentTitle") val documentTitle: String? = null,
    @SerializedName("model") val model: String? = null,
    @SerializedName("provider") val provider: String? = null,
    @SerializedName("language") val language: String? = null,
    @SerializedName("sourceLanguage") val sourceLanguage: String? = null,
    @SerializedName("targetLanguage") val targetLanguage: String? = null,
    @SerializedName("tone") val tone: String? = null,
    @SerializedName("voice") val voice: String? = null,
    /** The AI action, for feature `assist` only (contract A2). */
    @SerializedName("variant") val variant: String? = null,
    @SerializedName("platform") val platform: String = EventBatch.PLATFORM,
    @SerializedName("anonId") val anonId: String? = null,
    @SerializedName("appVersion") val appVersion: String? = null,
    @SerializedName("screen") val screen: String? = null
) {
    companion object {
        const val MAX_INPUT = 10_000
        const val MAX_OUTPUT = 20_000
        const val MAX_COMMENT = 2_000
        const val MAX_EXPECTED = 20_000
        private const val MAX_SUGGESTION = 500
        private const val MAX_SUGGESTIONS = 200
        private const val MAX_TITLE = 200
        /** Same as the backend's MAX_LANGUAGE_LENGTH: "chinese (traditional)" is 21 characters. */
        const val MAX_LANGUAGE_LENGTH = 40

        /**
         * The request for [target]. Text is trimmed to what the server takes, blank values are left out,
         * and [includeText] = false (Report a problem without the tick box) drops the user's text.
         * [expectedText] is what the user says the result should have been ("What should it be?");
         * it is left out when blank or when it is just the input text unchanged.
         */
        fun build(
            target: FeedbackTarget,
            rating: FeedbackRating?,
            issues: Collection<FeedbackIssue> = emptyList(),
            comment: String? = null,
            anonId: String? = null,
            appVersion: String? = null,
            includeText: Boolean = true,
            expectedText: String? = null
        ): FeedbackRequest = FeedbackRequest(
            feature = target.feature.api,
            requestId = target.requestId.clean(64),
            rating = rating?.api,
            issues = issues.sortedBy { it.ordinal }.map { it.api }.distinct().takeIf { it.isNotEmpty() },
            comment = comment.clean(MAX_COMMENT),
            inputText = if (includeText) target.inputText?.takeIf { it.isNotBlank() }?.take(MAX_INPUT) else null,
            outputText = if (includeText) target.outputText?.takeIf { it.isNotBlank() }?.take(MAX_OUTPUT) else null,
            suggestion = target.suggestion?.let {
                SuggestionRef(it.original.take(MAX_SUGGESTION), it.replacement.take(MAX_SUGGESTION), it.type.take(40))
            },
            expectedText = expectedText
                ?.takeIf { it.isNotBlank() && it != target.inputText }
                ?.take(MAX_EXPECTED),
            suggestions = target.suggestions
                ?.take(MAX_SUGGESTIONS)
                ?.map { SuggestionReport(it.original.take(MAX_SUGGESTION), it.replacement.take(MAX_SUGGESTION), it.type.take(40), it.status) }
                ?.takeIf { it.isNotEmpty() },
            documentId = target.document?.id.clean(64),
            documentTitle = target.document?.takeIf { it.id.isNotBlank() }?.title.clean(MAX_TITLE),
            model = target.model.clean(80),
            provider = target.provider.clean(40),
            language = target.language.clean(MAX_LANGUAGE_LENGTH),
            sourceLanguage = target.sourceLanguage.clean(MAX_LANGUAGE_LENGTH),
            targetLanguage = target.targetLanguage.clean(MAX_LANGUAGE_LENGTH),
            tone = target.tone.clean(40),
            voice = target.voice.clean(40),
            variant = if (target.feature == FeedbackFeature.ASSIST) target.assistAction.clean(40) else null,
            anonId = anonId.clean(64),
            appVersion = appVersion.clean(30),
            screen = target.screen.clean(60)
        )

        private fun String?.clean(max: Int): String? = this?.trim()?.take(max)?.takeIf { it.isNotEmpty() }
    }

    /** The server refuses feedback with no rating, no issue and no comment. */
    val isSendable: Boolean get() = rating != null || comment != null || !issues.isNullOrEmpty()
}

/**
 * The language code feedback and events use: `bo` for Tibetan, `en` for English, otherwise the
 * name the translate API takes ("nepali").
 */
fun languageCode(name: String?): String? = when (name?.lowercase()) {
    null, "" -> null
    "tibetan" -> "bo"
    "english" -> "en"
    else -> name.lowercase()
}

/** `bo` when [text] has Tibetan script, else `en` (the two writing languages the checker knows). */
fun writingLanguage(text: String): String = if (text.any { it.code in 0x0F00..0x0FFF }) "bo" else "en"

/** The text open in the in-app editor, for Report a problem's "Include the text I'm working on". Memory only. */
object WorkingText {
    @Volatile
    var current: String? = null
}
