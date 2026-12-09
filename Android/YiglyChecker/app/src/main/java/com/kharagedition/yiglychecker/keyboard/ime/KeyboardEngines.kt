package com.kharagedition.yiglychecker.keyboard.ime

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.english.LatinEnglishEngine
import com.kharagedition.yiglychecker.keyboard.core.english.LearnedWords
import com.kharagedition.yiglychecker.keyboard.core.english.Lexicon
import com.kharagedition.yiglychecker.keyboard.core.predict.PersonalLexicon
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanLanguageModel
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanSuggestionEngine
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.channels.FileChannel

/**
 * The keyboard's preferences and its two engines. The models (`tibetan.ylm`, `en_US.ygld`, the
 * same files the iOS keyboard ships) are memory-mapped straight from the APK and kept for the life
 * of the process, so reopening the keyboard costs nothing.
 */
object KeyboardEngines {
    private const val TAG = "YiglyKeyboard"

    /** The app's settings screen writes these; the keyboard reads them (same keys as iOS `KeyboardSettings`). */
    const val PREFS_NAME = "yigly_keyboard"

    fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun store(context: Context): KeyValueStore = PrefsStore(prefs(context))

    fun settings(context: Context): KeyboardSettings = KeyboardSettings(store(context))

    class PrefsStore(private val prefs: SharedPreferences) : KeyValueStore {
        override fun getString(key: String): String? = prefs.getString(key, null)
        override fun putString(key: String, value: String?) { prefs.edit().putString(key, value).apply() }
        override fun getBoolean(key: String): Boolean? = if (prefs.contains(key)) prefs.getBoolean(key, false) else null
        override fun putBoolean(key: String, value: Boolean) { prefs.edit().putBoolean(key, value).apply() }
    }

    @Volatile private var english: LatinEnglishEngine? = null
    @Volatile private var englishFailed = false
    @Volatile private var tibetan: TibetanSuggestionEngine? = null
    @Volatile private var tibetanFailed = false

    /** The English engine, or null when the dictionary can't be read (the bar then stays empty). */
    fun english(context: Context): LatinEnglishEngine? {
        english?.let { return it }
        if (englishFailed) return null
        synchronized(this) {
            english?.let { return it }
            return try {
                LatinEnglishEngine(Lexicon(mapAsset(context, "en_US.ygld")), LearnedWords(store(context))).also { english = it }
            } catch (e: Exception) {
                Log.e(TAG, "English dictionary not loaded", e)
                englishFailed = true
                null
            }
        }
    }

    /** The Tibetan engine, or null when the model can't be read. */
    fun tibetan(context: Context): TibetanSuggestionEngine? {
        tibetan?.let { return it }
        if (tibetanFailed) return null
        synchronized(this) {
            tibetan?.let { return it }
            return try {
                TibetanSuggestionEngine(TibetanLanguageModel(mapAsset(context, "tibetan.ylm")), PersonalLexicon(store(context))).also { tibetan = it }
            } catch (e: Exception) {
                Log.e(TAG, "Tibetan model not loaded", e)
                tibetanFailed = true
                null
            }
        }
    }

    /** Maps an uncompressed asset read-only; falls back to reading it into memory if the asset is compressed. */
    private fun mapAsset(context: Context, name: String): ByteBuffer {
        val assets = context.applicationContext.assets
        return try {
            assets.openFd(name).use { fd ->
                FileInputStream(fd.fileDescriptor).use { stream ->
                    stream.channel.map(FileChannel.MapMode.READ_ONLY, fd.startOffset, fd.length)
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "$name is not mappable, reading it into memory", e)
            ByteBuffer.wrap(assets.open(name).use { it.readBytes() })
        }
    }
}
