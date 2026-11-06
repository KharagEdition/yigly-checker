package com.kharagedition.yiglychecker.data.analytics

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Third parties (Firebase, Amplitude) get events and the user id only with analytics consent, which
 * is off by default; our backend applies consent server-side, a third party cannot.
 */
class ConsentGatedDestinationTest {

    private class Recorder : AnalyticsDestination {
        val events = mutableListOf<String>()
        var lastUserId: String? = "unset"
        var lastAnonId: String? = null
        override fun track(event: String, props: Map<String, Any?>, screen: String?) { events += event }
        override fun setUserId(userId: String?) { lastUserId = userId }
        override fun setAnonymousId(anonId: String) { lastAnonId = anonId }
    }

    private var consent = false
    private val recorder = Recorder()
    private val gate = ConsentGatedDestination(recorder) { consent }

    @Test
    fun withoutConsentNothingReachesTheThirdParty() {
        gate.setAnonymousId("install-1")
        gate.setUserId("uid-1")
        gate.track("check_requested", mapOf("text_chars" to 12), "assistant")

        assertTrue(recorder.events.isEmpty())
        assertNull(recorder.lastUserId)
        assertNull(recorder.lastAnonId)
    }

    @Test
    fun withConsentEventsAndIdsPass() {
        consent = true
        gate.setUserId("uid-1")
        gate.track("app_opened", emptyMap(), null)

        assertEquals(listOf("app_opened"), recorder.events)
        assertEquals("uid-1", recorder.lastUserId)
    }

    @Test
    fun turningConsentOnHandsOverTheIdsAskedForBefore() {
        gate.setAnonymousId("install-1")
        gate.setUserId("uid-1")
        consent = true
        gate.consentChanged()

        assertEquals("uid-1", recorder.lastUserId)
        assertEquals("install-1", recorder.lastAnonId)
    }

    @Test
    fun turningConsentOffTakesTheUserIdAway() {
        consent = true
        gate.setUserId("uid-1")
        consent = false
        gate.consentChanged()
        gate.track("app_opened", emptyMap(), null)

        assertNull(recorder.lastUserId)
        assertTrue(recorder.events.isEmpty())
    }

    @Test
    fun manifestStartsFirebaseOffAndDropsTheAdvertisingId() {
        val factory = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        val manifest = factory.newDocumentBuilder().parse(File("src/main/AndroidManifest.xml")).documentElement
        val android = "http://schemas.android.com/apk/res/android"
        val tools = "http://schemas.android.com/tools"

        val meta = manifest.getElementsByTagName("meta-data").let { list ->
            (0 until list.length).map { list.item(it) as Element }
                .associate { it.getAttributeNS(android, "name") to it.getAttributeNS(android, "value") }
        }
        assertEquals("false", meta["firebase_analytics_collection_enabled"])
        assertEquals("false", meta["google_analytics_adid_collection_enabled"])

        val permissions = manifest.getElementsByTagName("uses-permission").let { list ->
            (0 until list.length).map { list.item(it) as Element }
        }
        for (name in listOf(
            "com.google.android.gms.permission.AD_ID",
            "android.permission.ACCESS_ADSERVICES_AD_ID",
            "android.permission.ACCESS_ADSERVICES_ATTRIBUTION"
        )) {
            val p = permissions.single { it.getAttributeNS(android, "name") == name }
            assertEquals(name, "remove", p.getAttributeNS(tools, "node"))
        }
    }
}
