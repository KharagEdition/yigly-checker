package com.kharagedition.yiglychecker.assistant.rules

import android.app.ActivityManager
import android.app.Application
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import android.util.Log
import com.kharagedition.yiglychecker.BuildConfig
import kotlinx.coroutines.runBlocking
import java.io.File

/**
 * Harper (the English rules, [NativeHarper]) in its own process, `:english` (AndroidManifest.xml).
 *
 * Why a process: harper-core keeps its curated dictionaries in process-wide statics (about 220 MB on an
 * x86_64 emulator, measured by HarperDeviceParityTest), which freeing the linter does not give back.
 * In the app's process they would stay for as long as the keyboard or the accessibility service keeps
 * it alive. Here, when the last client unbinds ([RemoteHarper]: idle for a few minutes, or the app
 * is low on memory) the process ends and the memory goes back to the system.
 *
 * Not exported: only this app binds it. The text is linted in memory and never logged or stored.
 */
class HarperService : Service() {

    private val harper = NativeHarper(log = { if (BuildConfig.DEBUG) Log.d(TibetanRules.LOG_TAG, "harper $it") })

    @Volatile
    private var himalayan: List<String>? = null

    private val binder = object : IEnglishRules.Stub() {
        override fun lint(inputs: Array<String>?, himalayan: Array<String>?, user: Array<String>?): Array<String?>? {
            if (inputs == null) return null
            himalayan?.let { this@HarperService.himalayan = it.toList() }
            val fixed = this@HarperService.himalayan ?: return null
            val lists = WordLists(fixed, user?.toSet() ?: emptySet())
            // A binder thread: blocking is what it is for; NativeHarper serialises the calls.
            return runBlocking { harper.lint(inputs.toList()) { lists } }?.toTypedArray()
        }
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onUnbind(intent: Intent?): Boolean {
        // The last client left: end the process so harper-core's dictionaries are freed (see above).
        stopSelf()
        Handler(Looper.getMainLooper()).post { Process.killProcess(Process.myPid()) }
        return false
    }

    companion object {
        private const val PROCESS_SUFFIX = ":english"

        /** True in the `:english` process, where the app's start-up work is skipped. */
        fun isHarperProcess(context: Context): Boolean = processName(context)?.endsWith(PROCESS_SUFFIX) == true

        private fun processName(context: Context): String? =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) Application.getProcessName()
            else runCatching { File("/proc/self/cmdline").readText().trimEnd('\u0000') }.getOrNull()
                ?: (context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager)
                    ?.runningAppProcesses?.firstOrNull { it.pid == Process.myPid() }?.processName

        /**
         * Least memory for Harper on this phone: its process needs about 250 MB while the user writes.
         * Below this, or on a phone the system calls low-RAM, the English is not checked on the device
         * (the app asks the server's quick check; the keyboard does without).
         */
        const val MIN_TOTAL_MEMORY_BYTES = 3L * 1024 * 1024 * 1024

        fun phoneCanRunHarper(context: Context): Boolean {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
            if (am.isLowRamDevice) return false
            val info = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
            return info.totalMem >= MIN_TOTAL_MEMORY_BYTES
        }
    }
}
