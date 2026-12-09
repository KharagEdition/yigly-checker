package com.kharagedition.yiglychecker.assistant.rules

import android.content.Context
import android.util.Log
import com.kharagedition.yiglychecker.BuildConfig
import com.dokar.quickjs.QuickJs
import com.kharagedition.yiglychecker.assistant.RulesRun
import com.kharagedition.yiglychecker.assistant.RulesUpload
import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckAnswer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * A check that runs on this device and answers at once: no account, no network, no words from the
 * plan. [CheckSession][com.kharagedition.yiglychecker.assistant.CheckSession] shows its fixes until
 * the AI check answers. Null = nothing to say (not Tibetan, or the engine is unavailable).
 */
fun interface InstantCheck {
    suspend fun check(text: String): GrammarCheckResponse?

    /**
     * The same check, leaving alone the user's personal dictionary [words] (nothing that touches one
     * is in the answer). A check that does not know the dictionary ignores them; the session filters
     * every answer as well.
     */
    suspend fun check(text: String, words: List<String>): GrammarCheckResponse? = check(text)

    /**
     * One run for the session: the answer to show and, when this check can say what it found for the
     * rules-results upload ([com.kharagedition.yiglychecker.assistant.RulesUploader]), every result
     * with the engine that read each language. A check that cannot leaves [InstantRun.upload] null
     * and nothing is uploaded for it. An English engine on this device overrides this with
     * `engines = mapOf("en" to "<its name>")`.
     */
    suspend fun run(text: String, words: List<String>): InstantRun? =
        (if (words.isEmpty()) check(text) else check(text, words))?.let { InstantRun(it, null) }
}

/** [InstantCheck.run]'s answer: what to show, and what the rules found for the upload (null = nothing). */
data class InstantRun(val response: GrammarCheckResponse, val upload: RulesRun?)

/**
 * The Tibetan grammar rules, run on the device: the same TypeScript the extension, web app and
 * desktop app run (shared/basic-check/quick.ts, which reads the backend's Tibetan engine), bundled
 * into one JS file by tools/rules-bundle and run here in QuickJS. Nothing is ported to Kotlin, so a
 * rule fixed in the backend is fixed here on the next bundle build.
 *
 * Only the Tibetan runs of a text are read (the shared script splitter); English and other scripts
 * get nothing here. The text never leaves the device and nothing is stored.
 *
 * The QuickJS context is created on first use, off the caller's thread ([dispatcher]), and kept for
 * the life of the process (the app and the keyboard share it): about 1 MB of JS heap. Calls are
 * serialised. If QuickJS cannot load (a missing native library, or no memory for it right now), the
 * check answers null and the AI check carries on as before; after [FailureBackoff.MAX_FAILURES] failed
 * loads in a row it waits a cooldown ([backoff]) before loading again, so the rules come back once the
 * phone has the memory, without the app or the floating assistant being restarted.
 */
class TibetanRules(
    private val loadSource: () -> String,
    private val dispatcher: CoroutineDispatcher = Dispatchers.Default,
    /** Timings and counts only, never the text (debug builds log them; see [shared]). */
    private val log: (String) -> Unit = {},
    /** When to load again after failed loads (used under [mutex]). */
    private val backoff: FailureBackoff = FailureBackoff()
) : InstantCheck {
    private val mutex = Mutex()
    private var js: QuickJs? = null

    /** How long the last load took (reading the bundle and running it), in ms; -1 before the first load. */
    @Volatile
    var loadMillis: Long = -1L
        private set

    override suspend fun check(text: String): GrammarCheckResponse? = check(text, emptyList())

    override suspend fun check(text: String, words: List<String>): GrammarCheckResponse? = run(text, words)?.response

    /**
     * Shows only the sure fixes (the app has no card for an unsure place with options yet;
     * possibleIssues from the server are not shown either), and hands the upload every result, the
     * unsure places as flags, read by [RulesUpload.ENGINE_TIBETAN].
     */
    override suspend fun run(text: String, words: List<String>): InstantRun? {
        val started = System.nanoTime()
        val answer = quickCheck(text, words) ?: return null
        log("check: ${answer.corrections.size} fixes, ${answer.possibleIssues.size} unsure, ${text.length} chars, ${(System.nanoTime() - started) / 1_000_000} ms")
        return InstantRun(
            response = GrammarCheckResponse(original = text, language = "bo", corrections = answer.corrections),
            upload = RulesRun(text, RulesUpload.fixesFromAnswer(answer), mapOf("bo" to RulesUpload.ENGINE_TIBETAN))
        )
    }

    /**
     * The bundle's whole answer (sure fixes and unsure places), or null for text with no Tibetan,
     * text over [MAX_CHARS], or when the engine failed.
     */
    suspend fun quickCheck(text: String, words: List<String> = emptyList()): QuickCheckAnswer? {
        if (text.isBlank() || text.length > MAX_CHARS || !hasTibetan(text)) return null
        val json = (if (words.isEmpty()) call("tibetanQuickCheck", text) else call("tibetanQuickCheck", text, gson.toJson(words)))
            ?: return null
        val answer = runCatching { gson.fromJson(json, QuickCheckAnswer::class.java) }.getOrNull() ?: return null
        return answer.takeIf { it.original == text }
    }

    /** The bundle's script split of [text] as JSON (the shared/rule-fixtures/script-split.json contract). */
    suspend fun split(text: String): String? = call("split", text)

    /** QuickJS's own count of the memory it holds, in bytes; null before the first load. */
    suspend fun heapBytes(): Long? = withContext(dispatcher) { mutex.withLock { js?.memoryUsage?.memoryUsedSize } }

    /** Frees the QuickJS context (for example when the system is low on memory); the next check loads it again. */
    suspend fun release() = withContext(dispatcher) { mutex.withLock { closeLocked() } }

    /**
     * `YiglyRules.[function](args…)`: each argument a string (passed as a string literal, never as
     * code) or a whole number. Returns the function's JSON, or null when the engine is unavailable or
     * the call failed. The personal dictionary's functions go through this
     * ([com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine]).
     */
    suspend fun call(function: String, vararg args: Any): String? {
        require(function.isNotEmpty() && function.all { it in 'a'..'z' || it in 'A'..'Z' }) { "not a bundle function name" }
        val literals = args.joinToString(",") {
            when (it) {
                is Int, is Long -> it.toString()
                is String -> asciiLiteral(it)
                else -> throw IllegalArgumentException("a bundle argument is a string or a whole number")
            }
        }
        return evaluate("YiglyRules.$function($literals)")
    }

    private suspend fun evaluate(expression: String): String? = withContext(dispatcher) {
        mutex.withLock {
            val engine = js ?: loadLocked() ?: return@withLock null
            try {
                // Both ways only ASCII crosses the bridge: JNI passes strings as "modified UTF-8", which
                // writes a character outside the BMP (an emoji) differently from QuickJS's UTF-8 and
                // would move every offset after it.
                engine.evaluate<String>("$ASCII_JSON($expression)")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                // A broken context is dropped; the next call starts a fresh one.
                closeLocked()
                null
            }
        }
    }

    private suspend fun loadLocked(): QuickJs? {
        if (!backoff.canTry()) return null
        val started = System.nanoTime()
        var engine: QuickJs? = null
        return try {
            engine = QuickJs.create(dispatcher)
            // Caps so a bad bundle or an odd text cannot take the process down: a JS allocation over
            // the limit, or recursion deeper than the stack cap, throws inside QuickJS (caught in
            // [call], which drops the context) instead of exhausting the app's memory or the native
            // thread stack. The bundle needs about 1.5 MB of heap (docs/ai-models/MOBILE-RULES-SPIKE.md).
            //
            // No time limit: quickjs-kt 1.0.5 does not expose QuickJS's interrupt handler, and its
            // evaluate is one blocking native call, so withTimeoutOrNull could only stop waiting, not
            // stop the script; the mutex would stay held until it ends. Input is capped at MAX_CHARS
            // and the rules make bounded passes over it (about 60 ms for a long text on the spike).
            engine.memoryLimit = MEMORY_LIMIT_BYTES
            engine.maxStackSize = MAX_STACK_BYTES
            engine.evaluate<Any?>(loadSource(), BUNDLE_NAME)
            loadMillis = (System.nanoTime() - started) / 1_000_000
            log("loaded in $loadMillis ms")
            js = engine
            backoff.succeeded()
            engine
        } catch (e: CancellationException) {
            runCatching { engine?.close() }
            throw e
        } catch (e: Throwable) {
            // Includes UnsatisfiedLinkError: no QuickJS for this device's ABI.
            runCatching { engine?.close() }
            backoff.failed()
            null
        }
    }

    private fun closeLocked() {
        runCatching { js?.close() }
        js = null
    }

    companion object {
        /** The bundle in the APK's assets (shared/rules-bundle/, added as an assets folder). */
        const val BUNDLE_NAME = "yigly-rules.min.js"

        /** Longest text read: the same limit as the extension's basic check (shared/basic-check/basic.ts). */
        const val MAX_CHARS = 5000

        /** QuickJS heap cap: about 20 times what the bundle uses, so only a runaway script hits it. */
        const val MEMORY_LIMIT_BYTES = 32L * 1024 * 1024

        /**
         * QuickJS stack cap, well under the 1 MB native stack of a [Dispatchers.Default] thread, so
         * deep recursion is a JS error and not a native stack overflow (a crash).
         */
        const val MAX_STACK_BYTES = 512L * 1024

        /** Logcat tag of the debug timings (`adb logcat -s YiglyRules`). */
        const val LOG_TAG = "YiglyRules"

        private val gson = Gson()

        /** JS: a JSON text with every non-ASCII UTF-16 unit written as a backslash-u escape (still the same JSON). */
        private const val ASCII_JSON =
            "(function(s){return s.replace(/[\\u007f-\\uffff]/g,function(c){return '\\\\u'+('000'+c.charCodeAt(0).toString(16)).slice(-4)})})"

        /** [text] as a JS string literal of ASCII only: every UTF-16 unit outside printable ASCII is a backslash-u escape. */
        internal fun asciiLiteral(text: String): String {
            val out = StringBuilder(text.length + 16).append('"')
            for (c in text) {
                when {
                    c == '"' || c == '\\' -> out.append('\\').append(c)
                    c.code in 0x20..0x7e -> out.append(c)
                    else -> out.append("\\u").append(Integer.toHexString(c.code).padStart(4, '0'))
                }
            }
            return out.append('"').toString()
        }

        @Volatile
        private var shared: TibetanRules? = null

        /** The one instance of this process: the app's screens, the floating pill and the keyboard share it. */
        fun shared(context: Context): TibetanRules {
            shared?.let { return it }
            val app = context.applicationContext
            return synchronized(this) {
                shared ?: TibetanRules(
                    { app.assets.open(BUNDLE_NAME).bufferedReader().use { it.readText() } },
                    log = { if (BuildConfig.DEBUG) Log.d(LOG_TAG, it) }
                ).also { shared = it }
            }
        }

        /** Frees the shared context if there is one (system low on memory). */
        suspend fun releaseShared() {
            shared?.release()
        }

        /** Any letter of the Tibetan block (U+0F00–0FFF): otherwise there is nothing for the rules to read. */
        fun hasTibetan(text: String): Boolean = text.any { it in 'ༀ'..'࿿' }
    }
}
