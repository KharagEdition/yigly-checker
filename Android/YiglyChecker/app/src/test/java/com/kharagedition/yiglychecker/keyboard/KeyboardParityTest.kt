package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.assistant.FeedbackSession
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackRequest
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.data.repository.QuotaRefresh
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.Throttle
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Keyboard parity with iOS: KBD-8 (quota), KBD-9 (thumbs), KBD-14 (event), KBD-15 (clipboard), KBD-20 (manifest). */
@OptIn(ExperimentalCoroutinesApi::class)
class KeyboardParityTest {

    private val target = FeedbackTarget(feature = FeedbackFeature.GRAMMAR, screen = "keyboard_panel", requestId = "r1", inputText = "teh", outputText = "the")

    @Test
    fun `keyboard thumbs down is sent at once, without a sheet`() = runTest {
        val sent = mutableListOf<FeedbackRequest>()
        val f = FeedbackSession(backgroundScope, send = { sent += it; true }, canType = false)
        f.thumbsDown(target)
        runCurrent()
        assertEquals(listOf("down"), sent.map { it.rating })
        assertNull(f.draft.value)
        // Sheet-only actions do nothing in the keyboard's session... the UI hides them.
        assertFalse(f.canType)
    }

    @Test
    fun `app thumbs down still opens the sheet`() = runTest {
        val sent = mutableListOf<FeedbackRequest>()
        val f = FeedbackSession(backgroundScope, send = { sent += it; true })
        f.thumbsDown(target)
        runCurrent()
        assertTrue(sent.isEmpty())
        assertTrue(f.draft.value != null)
    }

    @Test
    fun `quota is read on each opening and saved, one read at a time`() = runTest {
        val saved = mutableListOf<UserQuota>()
        var calls = 0
        val gate = CompletableDeferred<Unit>()
        val q = QuotaRefresh(backgroundScope, fetch = { calls++; gate.await(); UserQuota() }, save = { saved += it })
        q.refresh()
        q.refresh() // still running: no second request
        runCurrent()
        assertEquals(1, calls)
        gate.complete(Unit)
        runCurrent()
        assertEquals(1, saved.size)
        q.refresh()
        runCurrent()
        assertEquals(2, calls)
    }

    @Test
    fun `failed quota read keeps the cached plan`() = runTest {
        val saved = mutableListOf<UserQuota>()
        QuotaRefresh(backgroundScope, fetch = { null }, save = { saved += it }).refresh()
        runCurrent()
        assertTrue(saved.isEmpty())
    }

    @Test
    fun `keyboard_opened at most every ten minutes`() {
        var now = 0L
        val t = Throttle(10 * 60 * 1000L) { now }
        assertTrue(t.tryFire())
        now += 9 * 60 * 1000L
        assertFalse(t.tryFire())
        now += 61 * 1000L
        assertTrue(t.tryFire())
    }

    @Test
    fun `expired clipboard items are deleted from storage, not just hidden`() {
        val store: KeyValueStore = InMemoryKeyValueStore()
        var now = 0L
        val h = ClipboardHistory(store) { now }
        h.add("one-time code 123456")
        now += ClipboardHistory.EXPIRY_MILLIS + 1
        assertTrue(h.items.isEmpty())
        assertNull(store.getString(ClipboardHistory.KEY))
    }

    @Test
    fun `manifest asks for no overlay or foreground-service permission`() {
        val manifest = listOf("src/main/AndroidManifest.xml", "app/src/main/AndroidManifest.xml").map(::File).first { it.exists() }.readText()
        assertFalse(manifest.contains("android.permission.SYSTEM_ALERT_WINDOW"))
        assertFalse(manifest.contains("android.permission.FOREGROUND_SERVICE"))
    }
}
