package com.kharagedition.yiglychecker.data.analytics

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class CompositeEventSinkTest {

    private class Recorder : AnalyticsDestination {
        val events = mutableListOf<String>()
        val users = mutableListOf<String?>()
        override fun track(event: String, props: Map<String, Any?>, screen: String?) { events += event }
        override fun setUserId(userId: String?) { users += userId }
    }

    private class Broken : AnalyticsDestination {
        override fun track(event: String, props: Map<String, Any?>, screen: String?) = error("boom")
        override fun setUserId(userId: String?) = error("boom")
    }

    @Test
    fun `an event reaches every destination`() {
        val a = Recorder()
        val b = Recorder()
        CompositeEventSink(listOf(a, b)).track("app_opened", emptyMap(), null)
        assertThat(a.events).containsExactly("app_opened")
        assertThat(b.events).containsExactly("app_opened")
    }

    @Test
    fun `a failing destination neither throws nor stops the others`() {
        val ok = Recorder()
        val failures = mutableListOf<String>()
        val sink = CompositeEventSink(listOf(Broken(), ok)) { name, _ -> failures += name }
        sink.track("app_opened", emptyMap(), null)
        sink.setUserId("u1")
        assertThat(ok.events).containsExactly("app_opened")
        assertThat(ok.users).containsExactly("u1")
        assertThat(failures).containsExactly("Broken", "Broken")
    }

    @Test
    fun `sign-out clears the user everywhere`() {
        val a = Recorder()
        CompositeEventSink(listOf(a)).apply { setUserId("u1"); setUserId(null) }
        assertThat(a.users).containsExactly("u1", null).inOrder()
    }
}
