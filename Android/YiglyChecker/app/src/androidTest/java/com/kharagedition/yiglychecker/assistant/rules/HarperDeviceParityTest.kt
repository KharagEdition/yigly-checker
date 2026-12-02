package com.kharagedition.yiglychecker.assistant.rules

import android.app.ActivityManager
import android.content.Context
import android.os.Debug
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.gson.Gson
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckAnswer
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The English parity fixture on a real phone or emulator: the app's own libyigly_harper.so (this
 * device's ABI) and rules bundle must give exactly the extension's answers
 * (shared/rule-fixtures/english-basic-check.json). Also logs load time, check time and native heap
 * (`adb logcat -s HarperParity`).
 */
@RunWith(AndroidJUnit4::class)
class HarperDeviceParityTest {

    private fun pssMb(): Int = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }.totalPss / 1024

    @Test
    fun the_phone_gives_the_extension_s_answers() = runBlocking {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val app = instrumentation.targetContext
        val fixture = instrumentation.context.assets.open("english-basic-check.json").bufferedReader().use { it.readText() }
        val rules = TibetanRules({ app.assets.open(TibetanRules.BUNDLE_NAME).bufferedReader().use { it.readText() } })
        val harper = NativeHarper()
        val device = DeviceRules(rules, harper)
        val gson = Gson()
        val heapBefore = Debug.getNativeHeapAllocatedSize()
        val pssBefore = pssMb()

        val cases = JsonParser.parseString(fixture).asJsonObject["cases"].asJsonArray.map { it.asJsonObject }
        val started = System.nanoTime()
        val failures = cases.mapNotNull { c: JsonObject ->
            val text = c["text"].asString
            val words = c["words"]?.asJsonArray?.map { it.asString } ?: emptyList()
            val want = gson.fromJson(c["answer"], QuickCheckAnswer::class.java)
            val got = device.basicCheck(text, words)
            when {
                got == null -> if (text.isBlank()) null else "${c["id"].asString}: no answer"
                !got.englishChecked && got.plan.inputs.isNotEmpty() -> "${c["id"].asString}: English not checked (Harper did not load?)"
                got.answer.corrections != want.corrections || got.answer.possibleIssues != want.possibleIssues ->
                    "${c["id"].asString}: got ${gson.toJson(got.answer)}"
                else -> null
            }
        }
        val millis = (System.nanoTime() - started) / 1_000_000
        val pssLoaded = pssMb()
        Log.i(
            "HarperParity",
            "${cases.size} cases in $millis ms (Harper load ${harper.loadMillis} ms); native heap +" +
                "${(Debug.getNativeHeapAllocatedSize() - heapBefore) / (1024 * 1024)} MB; process PSS $pssBefore -> $pssLoaded MB"
        )
        harper.release()
        Log.i("HarperParity", "after release: native heap +${(Debug.getNativeHeapAllocatedSize() - heapBefore) / (1024 * 1024)} MB, process PSS ${pssMb()} MB")
        rules.release()
        assertTrue("${failures.size} of ${cases.size} differ:\n${failures.joinToString("\n")}", failures.isEmpty())
    }

    /**
     * The app's real path: Harper in its own process (HarperService through RemoteHarper). Same
     * answers; this process stays small, and the `:english` process ends on release.
     */
    @Test
    fun harper_in_its_own_process_gives_the_same_answers_and_ends_on_release() = runBlocking {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val app = instrumentation.targetContext
        val fixture = instrumentation.context.assets.open("english-basic-check.json").bufferedReader().use { it.readText() }
        val rules = TibetanRules({ app.assets.open(TibetanRules.BUNDLE_NAME).bufferedReader().use { it.readText() } })
        val remote = RemoteHarper(app)
        val device = DeviceRules(rules, remote)
        val gson = Gson()
        val pssBefore = pssMb()
        val cases = JsonParser.parseString(fixture).asJsonObject["cases"].asJsonArray.map { it.asJsonObject }
        val failures = cases.mapNotNull { c ->
            val text = c["text"].asString
            val words = c["words"]?.asJsonArray?.map { it.asString } ?: emptyList()
            val want = gson.fromJson(c["answer"], QuickCheckAnswer::class.java)
            val got = device.basicCheck(text, words)
            when {
                got == null -> if (text.isBlank()) null else "${c["id"].asString}: no answer"
                !got.englishChecked && got.plan.inputs.isNotEmpty() -> "${c["id"].asString}: English not checked"
                got.answer.corrections != want.corrections || got.answer.possibleIssues != want.possibleIssues -> "${c["id"].asString}: differs"
                else -> null
            }
        }
        val started = System.nanoTime()
        device.check("Yesterday me and my freind goes to the market and we buyed a apple.")
        val oneCheck = (System.nanoTime() - started) / 1_000_000
        val am = app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val english = am.runningAppProcesses.firstOrNull { it.processName.endsWith(":english") }
        val englishPss = english?.let { am.getProcessMemoryInfo(intArrayOf(it.pid))[0].totalPss / 1024 }
        Log.i("HarperParity", "own process: ${cases.size} cases; one check $oneCheck ms; this process PSS $pssBefore -> ${pssMb()} MB; :english PSS $englishPss MB")
        remote.release()
        var gone = false
        repeat(50) { if (!gone) { delay(100); gone = am.runningAppProcesses.none { it.processName.endsWith(":english") } } }
        Log.i("HarperParity", "after release: :english process ended = $gone")
        rules.release()
        assertTrue("${failures.size} of ${cases.size} differ:\n${failures.joinToString("\n")}", failures.isEmpty())
        assertTrue(":english process still running after release", gone)
    }
}
