package com.kharagedition.yiglychecker.assistant

import com.google.gson.JsonArray
import com.google.gson.JsonNull
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckAnswer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Rules results upload (owner decision 2026-12-02; docs/analytics/ANALYTICS-PLAN.md §4.2, D2/D4): when
// the user is signed in and ONLINE, the FINAL text the on-device rules checked is sent with the rules'
// results (POST /v1/rules/results), so the server can compare them with the AI's. Offline, or signed
// out, nothing is stored and nothing is queued.
//
// The contract and the reference logic are shared/basic-check/rules-upload.ts (web, extension,
// desktop); this is the same logic in Kotlin, held to the same fixture
// (shared/rule-fixtures/rules-upload.json, RulesUploadTest). iOS does the same in YiglyCore.

/** Why a field's text counts as final now. */
enum class UploadTrigger(val wire: String) {
    /** [RulesUpload.IDLE_MILLIS] without a new rules run. */
    IDLE("idle"),
    /** The field lost focus, the keyboard went away or the input finished. */
    BLUR("blur"),
    /** An AI check of the same text started. */
    AI_CHECK("ai_check"),
    /** The user accepted a fix (or used a rewrite). */
    ACCEPT("accept"),
    /** The keyboard's panel or the editor closed. */
    CLOSE("close")
}

/** One rules result, offsets in UTF-16 units (a Kotlin String index). */
data class UploadFix(
    val start: Int,
    val end: Int,
    val original: String,
    val replacement: String,
    /** The Tibetan rule's id, the English engine's lint kind, or null when unknown. */
    val ruleId: String?,
    val errorType: String,
    /** [KIND_FIX] a sure correction, [KIND_FLAG] a possible issue with [options]. */
    val kind: String,
    /** Flags only, at most 10. */
    val options: List<String>? = null
) {
    companion object {
        const val KIND_FIX = "fix"
        const val KIND_FLAG = "flag"
    }
}

data class UploadItem(
    val text: String,
    /** "en" or "bo": what the rules read the paragraph as ([RulesUpload.languageOf]). */
    val language: String,
    val engine: String,
    val engineVersion: String? = null,
    /** The client's own random id for the field; never a package name, a URL or a field hint. */
    val fieldId: String? = null,
    val trigger: UploadTrigger,
    val fixes: List<UploadFix>
)

data class RulesUploadBatch(
    val platform: String,
    val appVersion: String?,
    val items: List<UploadItem>
)

/**
 * One run of the on-device rules over [text]: every result on the whole text's offsets, and which
 * engine read each language ("bo" → "tibetan-rules"; an English engine adds "en" → its name).
 * Paragraphs in a language with no engine here are not sent: nothing on this device read them.
 */
data class RulesRun(
    val text: String,
    val fixes: List<UploadFix>,
    val engines: Map<String, String>,
    val engineVersions: Map<String, String> = emptyMap()
)

/** Where [CheckSession] reports rules runs and the moments the text becomes final. */
interface RulesUploadSink {
    /** The rules just read [run] in [fieldId] (after every local run). Nothing is sent now; restarts the idle timer. */
    fun update(fieldId: String, run: RulesRun)

    /**
     * [fieldId]'s text is final now. With [onlyText], only when the pending text is exactly that (an
     * AI check of the same text). Returns the number of paragraphs handed to the sender.
     */
    fun settle(fieldId: String, trigger: UploadTrigger, onlyText: String? = null): Int

    /** Drops pending text and memory without sending (sign-out, a field that must not be read). Null = every field. */
    fun forget(fieldId: String? = null)

    /** Uploads nothing (tests, previews). */
    object None : RulesUploadSink {
        override fun update(fieldId: String, run: RulesRun) = Unit
        override fun settle(fieldId: String, trigger: UploadTrigger, onlyText: String?): Int = 0
        override fun forget(fieldId: String?) = Unit
    }
}

object RulesUpload {
    /** Quiet time after the last rules run before the field's text counts as final. */
    const val IDLE_MILLIS = 12_000L
    /** Items per request (the server refuses more). */
    const val MAX_ITEMS = 20
    /** Fixes per item (the server refuses more; extra fixes are left out). */
    const val MAX_FIXES = 200
    /** Characters per paragraph (trimmed); a longer paragraph is not sent. */
    const val MAX_CHARS = 5000
    /** Options per flag. */
    const val MAX_OPTIONS = 10
    /** Paragraphs remembered as sent per field (oldest forgotten first). */
    const val SENT_PER_FIELD = 500
    /** Fields remembered (oldest forgotten first). */
    const val MAX_FIELDS = 50

    const val PLATFORM = "android"
    const val ENGINE_TIBETAN = "tibetan-rules"
    const val ENGINE_HARPER = "harper"

    /** A paragraph of a text: [start, end) of the whole text, without its line break. */
    data class Paragraph(val text: String, val start: Int, val end: Int)

    private val LINE_BREAK = Regex("\r\n|\r|\n|\u2028|\u2029")

    /** Splits on line breaks (CRLF, CR, LF, U+2028, U+2029); blank paragraphs are left out. */
    fun paragraphsOf(text: String): List<Paragraph> {
        val out = mutableListOf<Paragraph>()
        var at = 0
        for (m in LINE_BREAK.findAll(text)) {
            val slice = text.substring(at, m.range.first)
            if (jsTrim(slice).isNotEmpty()) out += Paragraph(slice, at, m.range.first)
            at = m.range.last + 1
        }
        val last = text.substring(at)
        if (jsTrim(last).isNotEmpty()) out += Paragraph(last, at, text.length)
        return out
    }

    /**
     * JavaScript's `String.prototype.trim` (the server's and the TS module's): its white space and line
     * terminators, which are not Kotlin's. U+FEFF is white space in JS and not in Kotlin; U+001C–U+001F
     * the other way round. A paragraph Kotlin keeps and the server trims to "" fails the whole batch (422).
     */
    fun jsTrim(s: String): String {
        var start = 0
        var end = s.length
        while (start < end && isJsSpace(s[start])) start++
        while (end > start && isJsSpace(s[end - 1])) end--
        return s.substring(start, end)
    }

    fun isJsSpace(c: Char): Boolean = when (c.code) {
        in 0x09..0x0D, 0x20, 0xA0, 0x1680, in 0x2000..0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true
        else -> false
    }

    /** Tibetan ("bo") when the paragraph has at least as many Tibetan characters as Latin letters, and one. */
    fun languageOf(text: String): String {
        val bo = text.count { it in 'ༀ'..'࿿' }
        val en = text.count { it in 'A'..'Z' || it in 'a'..'z' }
        return if (bo > 0 && bo >= en) "bo" else "en"
    }

    /** The shared contract's engine names (the TS module's defaultEngine): the fixture expects these. */
    fun defaultEngine(language: String): String = if (language == "bo") ENGINE_TIBETAN else ENGINE_HARPER

    /** The fixes inside [p], moved to the paragraph's own offsets; one crossing its edge is left out. */
    fun fixesInParagraph(fixes: List<UploadFix>, p: Paragraph): List<UploadFix> =
        fixes.filter { it.start >= p.start && it.end <= p.end && it.start <= it.end }
            .map { it.copy(start = it.start - p.start, end = it.end - p.start) }
            .sortedWith(compareBy<UploadFix> { it.start }.thenBy { it.end })
            .take(MAX_FIXES)

    /**
     * The items to send for [text] (fixes on the whole text), skipping paragraphs in [sent], paragraphs
     * over [MAX_CHARS] and paragraphs whose language [engineFor] has no engine for. Pure.
     */
    fun itemsToSend(
        text: String,
        fixes: List<UploadFix>,
        sent: Set<String>,
        trigger: UploadTrigger,
        fieldId: String? = null,
        engineFor: (String) -> String? = ::defaultEngine,
        engineVersion: (String) -> String? = { null }
    ): List<UploadItem> {
        val items = mutableListOf<UploadItem>()
        for (p in paragraphsOf(text)) {
            if (p.text in sent || jsTrim(p.text).length > MAX_CHARS) continue
            val language = languageOf(p.text)
            val engine = engineFor(language) ?: continue
            items += UploadItem(
                text = p.text,
                language = language,
                engine = engine,
                engineVersion = engineVersion(language)?.takeIf { it.isNotEmpty() },
                fieldId = fieldId,
                trigger = trigger,
                fixes = fixesInParagraph(fixes, p)
            )
        }
        return items
    }

    /** The on-device Tibetan rules' answer as upload fixes: sure fixes, then unsure places (flags). */
    fun fixesFromAnswer(answer: QuickCheckAnswer): List<UploadFix> {
        val text = answer.original
        fun valid(start: Int, end: Int) = start in 0..end && end <= text.length
        val out = mutableListOf<UploadFix>()
        for (c in answer.corrections) {
            if (!valid(c.startIndex, c.endIndex)) continue
            out += UploadFix(
                start = c.startIndex,
                end = c.endIndex,
                original = c.original.ifEmpty { text.substring(c.startIndex, c.endIndex) },
                replacement = c.replacement,
                ruleId = null,
                errorType = c.errorType.ifBlank { "grammar" },
                kind = UploadFix.KIND_FIX
            )
        }
        for (p in answer.possibleIssues) {
            if (!valid(p.startIndex, p.endIndex)) continue
            out += UploadFix(
                start = p.startIndex,
                end = p.endIndex,
                original = p.original.ifEmpty { text.substring(p.startIndex, p.endIndex) },
                replacement = p.options.firstOrNull() ?: "",
                ruleId = p.ruleId.takeIf { it.isNotBlank() },
                errorType = p.errorType.ifBlank { "grammar" },
                kind = UploadFix.KIND_FLAG,
                options = p.options.take(MAX_OPTIONS)
            )
        }
        return out
    }

    /**
     * The request body. Built by hand so `ruleId` is sent as an explicit null and the optional fields
     * (appVersion, engineVersion, fieldId, options) are left out when there is nothing to say.
     */
    fun toJson(batch: RulesUploadBatch): JsonObject = JsonObject().apply {
        addProperty("platform", batch.platform)
        batch.appVersion?.takeIf { it.isNotEmpty() }?.let { addProperty("appVersion", it) }
        add("items", JsonArray().apply { batch.items.forEach { add(itemJson(it)) } })
    }

    fun itemJson(item: UploadItem): JsonObject = JsonObject().apply {
        addProperty("text", item.text)
        addProperty("language", item.language)
        addProperty("engine", item.engine)
        item.engineVersion?.let { addProperty("engineVersion", it) }
        item.fieldId?.let { addProperty("fieldId", it) }
        addProperty("trigger", item.trigger.wire)
        add("fixes", JsonArray().apply { item.fixes.forEach { add(fixJson(it)) } })
    }

    fun fixJson(f: UploadFix): JsonObject = JsonObject().apply {
        addProperty("start", f.start)
        addProperty("end", f.end)
        addProperty("original", f.original)
        addProperty("replacement", f.replacement)
        if (f.ruleId == null) add("ruleId", JsonNull.INSTANCE) else addProperty("ruleId", f.ruleId)
        addProperty("errorType", f.errorType)
        addProperty("kind", f.kind)
        f.options?.let { opts -> add("options", JsonArray().apply { opts.forEach { add(it) } }) }
    }
}

/**
 * Collects each field's latest rules run and sends the final text once it settles (see the contract
 * in shared/basic-check/rules-upload.ts). One per process; the app's editor, the floating pill and the
 * keyboard share it, each field under its own random id.
 *
 * Signed out or offline at the moment of sending: the text is dropped, never queued. A failed request
 * is dropped too (no retry, no WorkManager), so nothing piles up on the device.
 */
class RulesUploader(
    /** Runs the idle timers and the sends; outlives any one screen. */
    private val scope: CoroutineScope,
    /** POST /v1/rules/results with the user's token. Errors are ignored. */
    private val send: suspend (RulesUploadBatch) -> Unit,
    private val isOnline: () -> Boolean,
    private val isSignedIn: () -> Boolean,
    private val appVersion: String? = null,
    /**
     * Which sign-in is current (changes on every sign-in and sign-out). Text read under one is never
     * sent under another: a pending text whose account differs at the moment of sending is dropped.
     */
    private val account: () -> Any? = { null },
    private val idleMillis: Long = RulesUpload.IDLE_MILLIS,
    private val platform: String = RulesUpload.PLATFORM
) : RulesUploadSink {

    private class FieldState {
        var run: RulesRun? = null
        /** [account] when [run] was read. */
        var account: Any? = null
        var timer: Job? = null
        val sent = LinkedHashSet<String>()
    }

    private val lock = Any()
    /** Insertion order = oldest first, for [RulesUpload.MAX_FIELDS]. */
    private val fields = LinkedHashMap<String, FieldState>()

    override fun update(fieldId: String, run: RulesRun) {
        synchronized(lock) {
            val s = stateOf(fieldId)
            s.timer?.cancel()
            s.timer = null
            // Text read while signed out is never kept (it could otherwise go out under the next sign-in).
            s.run = run.takeIf { RulesUpload.jsTrim(it.text).isNotEmpty() && isSignedIn() }
            s.account = account()
            if (s.run == null) return
            s.timer = scope.launch {
                delay(idleMillis)
                settle(fieldId, UploadTrigger.IDLE)
            }
        }
    }

    override fun settle(fieldId: String, trigger: UploadTrigger, onlyText: String?): Int {
        val items: List<UploadItem>
        synchronized(lock) {
            val s = fields[fieldId] ?: return 0
            val run = s.run ?: return 0
            if (onlyText != null && run.text != onlyText) return 0
            // Taken: whatever happens next, this text is not sent again unless the rules read it again.
            if (trigger != UploadTrigger.IDLE) s.timer?.cancel()
            s.timer = null
            s.run = null
            if (RulesUpload.jsTrim(run.text).isEmpty() || !isSignedIn() || !isOnline()) return 0
            // Read under another sign-in (or signed out): never sent with this account's token.
            if (s.account != account()) return 0
            items = RulesUpload.itemsToSend(
                run.text, run.fixes, s.sent, trigger, fieldId,
                engineFor = { run.engines[it] },
                engineVersion = { run.engineVersions[it] }
            )
            if (items.isEmpty()) return 0
            for (it in items) {
                s.sent.add(it.text)
                if (s.sent.size > RulesUpload.SENT_PER_FIELD) s.sent.remove(s.sent.first())
            }
        }
        for (chunk in items.chunked(RulesUpload.MAX_ITEMS)) {
            val batch = RulesUploadBatch(platform, appVersion?.takeIf { it.isNotEmpty() }, chunk)
            scope.launch {
                try {
                    send(batch)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Throwable) {
                    // Dropped: no retry, no queue.
                }
            }
        }
        return items.size
    }

    /** Every field with a pending text is final now (the app is closing). */
    fun settleAll(trigger: UploadTrigger): Int =
        synchronized(lock) { fields.keys.toList() }.sumOf { settle(it, trigger) }

    override fun forget(fieldId: String?) {
        synchronized(lock) {
            val it = fields.entries.iterator()
            while (it.hasNext()) {
                val (id, s) = it.next()
                if (fieldId != null && id != fieldId) continue
                s.timer?.cancel()
                it.remove()
            }
        }
    }

    /** Tests: the text waiting to be sent for [fieldId], or "". */
    internal fun pending(fieldId: String): String = synchronized(lock) { fields[fieldId]?.run?.text ?: "" }

    private fun stateOf(fieldId: String): FieldState {
        fields[fieldId]?.let { return it }
        val s = FieldState()
        fields[fieldId] = s
        while (fields.size > RulesUpload.MAX_FIELDS) {
            val oldest = fields.keys.first()
            fields.remove(oldest)?.timer?.cancel()
        }
        return s
    }
}
