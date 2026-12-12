package com.kharagedition.yiglychecker.keyboard.ime

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import androidx.core.content.ContextCompat
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.keyboard.core.KeySound
import com.kharagedition.yiglychecker.keyboard.core.KeySoundKind
import com.kharagedition.yiglychecker.keyboard.core.KeySoundStyle

/**
 * Plays the keyboard's own key sounds ([KeySound] holds the rules). A `SoundPool` with the samples
 * loaded ahead of the first key, so a press costs no decoding; the samples play on the system
 * sound stream, so loudness follows the phone's system volume and the stream is muted with the
 * ringer. Used by the keyboard service (released with it) and by the settings screen's preview.
 *
 * It replaces the system's key click effect, which plays nothing unless the phone's own
 * "Touch sounds" setting is on (KeySoundTest keeps that call out of the keyboard).
 */
class KeySoundPlayer(context: Context) {
    private val context = context.applicationContext
    private val audio = this.context.getSystemService(AudioManager::class.java)
    private val notifications = this.context.getSystemService(NotificationManager::class.java)
    private var pool: SoundPool? = null
    /** Sample → SoundPool id, for every sample asked for with [prepare]. */
    private val ids = HashMap<Pair<KeySoundStyle, KeySound.Sample>, Int>()
    /** Guards [loaded] and [waiting]: the load callback may come on another thread. */
    private val lock = Any()
    private val loaded = HashSet<Int>()
    /** A press that came before its sample finished loading (the settings preview): played on load. */
    private var waiting: Pair<Int, KeySound.Play>? = null

    @Volatile private var ringerMode = KeySound.RINGER_MODE_NORMAL
    @Volatile private var interruptionFilter = KeySound.INTERRUPTION_FILTER_ALL
    private var listening = false
    /** Silent, vibrate and Do Not Disturb are followed as they change, not asked for on every key. */
    private val modeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) = readMode()
    }

    /** Loads the samples of [styles] (those not loaded yet) and reads the ringer. Main thread. */
    fun prepare(styles: Collection<KeySoundStyle>) {
        val soundPool = pool ?: SoundPool.Builder()
            .setMaxStreams(MAX_STREAMS)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .build()
            .also { created ->
                created.setOnLoadCompleteListener { _, id, status -> if (status == 0) onLoaded(id) }
                pool = created
            }
        for (style in styles) for (sample in KeySound.Sample.entries) {
            val key = style to sample
            if (key !in ids) ids[key] = soundPool.load(context, resource(style, sample), 1)
        }
        if (!listening) {
            val filter = IntentFilter(AudioManager.RINGER_MODE_CHANGED_ACTION)
            filter.addAction(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED)
            ContextCompat.registerReceiver(context, modeReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
            listening = true
        }
        readMode()
    }

    /** One press. Nothing on silent, vibrate or Do Not Disturb, or before [prepare]. */
    fun play(style: KeySoundStyle, kind: KeySoundKind) {
        if (!KeySound.audible(true, ringerMode, interruptionFilter)) return
        val play = KeySound.play(kind)
        val id = ids[style to play.sample] ?: return
        val ready = synchronized(lock) {
            if (id in loaded) true else { waiting = id to play; false }
        }
        if (ready) start(id, play)
    }

    fun release() {
        if (listening) {
            try { context.unregisterReceiver(modeReceiver) } catch (_: IllegalArgumentException) {}
            listening = false
        }
        pool?.release()
        pool = null
        ids.clear()
        synchronized(lock) { loaded.clear(); waiting = null }
    }

    private fun onLoaded(id: Int) {
        val due = synchronized(lock) {
            loaded.add(id)
            waiting?.takeIf { it.first == id }?.also { waiting = null }
        }
        if (due != null) start(due.first, due.second)
    }

    private fun start(id: Int, play: KeySound.Play) {
        pool?.play(id, play.volume, play.volume, 1, 0, play.rate)
    }

    private fun readMode() {
        ringerMode = audio?.ringerMode ?: KeySound.RINGER_MODE_NORMAL
        interruptionFilter = notifications?.currentInterruptionFilter ?: KeySound.INTERRUPTION_FILTER_UNKNOWN
    }

    /** The files [KeySound.resourceName] names (KeySoundTest checks each one is in `res/raw`). */
    private fun resource(style: KeySoundStyle, sample: KeySound.Sample): Int = when (style) {
        KeySoundStyle.SOFT -> if (sample == KeySound.Sample.KEY) R.raw.key_soft else R.raw.key_soft_mod
        KeySoundStyle.TYPEWRITER -> if (sample == KeySound.Sample.KEY) R.raw.key_typewriter else R.raw.key_typewriter_mod
        KeySoundStyle.POP -> if (sample == KeySound.Sample.KEY) R.raw.key_pop else R.raw.key_pop_mod
    }

    private companion object {
        /** Fast typing overlaps a few 30–60 ms samples; more would only pile up. */
        const val MAX_STREAMS = 4
    }
}
