package com.kharagedition.yiglychecker.domain.model

import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.remote.dto.ProfileResponse
import com.kharagedition.yiglychecker.data.repository.ProfileRepositoryImpl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** GET /v1/user/profile `data` parsed with Gson (as Retrofit does) and mapped; PUT bodies for one change. */
class ProfileMappingTest {

    private val gson = Gson()

    private fun parse(dataJson: String): UserProfile =
        gson.fromJson(dataJson, ProfileResponse::class.java).profile.toUserProfile()

    @Test
    fun `full profile with preferences and consent`() {
        val p = parse(
            """
            {"profile": {
              "userId": "u1", "ageGroup": "25_34", "gender": "male", "country": "in", "region": "Dharamsala",
              "occupation": "teacher", "tibetanLevel": "fluent", "writesFor": ["school", "work"],
              "heardFrom": "friend",
              "preferences": {"interfaceLanguage": "bo", "rewriteStyle": "formal", "translateTo": "English",
                              "autoCheck": false, "voiceSample": "short and warm"},
              "consent": {"analytics": true, "marketing": false, "research": true, "consentedAt": "2026-11-01T00:00:00Z"},
              "createdAt": "x", "updatedAt": "y", "schemaVersion": 1
            }}
            """
        )
        assertEquals("25_34", p.ageGroup)
        assertEquals("male", p.gender)
        assertEquals("IN", p.country)
        assertEquals("Dharamsala", p.region)
        assertEquals("teacher", p.occupation)
        assertEquals("fluent", p.tibetanLevel)
        assertEquals(listOf("school", "work"), p.writesFor)
        assertEquals("friend", p.heardFrom)
        assertEquals("bo", p.preferences.interfaceLanguage)
        assertEquals("formal", p.preferences.rewriteStyle)
        assertEquals("english", p.preferences.translateTo)
        assertEquals(false, p.preferences.autoCheck)
        assertEquals("short and warm", p.preferences.voiceSample)
        assertEquals(Consent(analytics = true, research = true, marketing = false), p.consent)
    }

    @Test
    fun `null profile is an empty one`() {
        val p = parse("""{"profile": null}""")
        assertEquals(UserProfile(), p)
        assertNull(p.preferences.autoCheck)
        assertTrue(p.writesFor.isEmpty())
        assertFalse(p.consent.analytics)
    }

    @Test
    fun `profile without preferences leaves every preference unset`() {
        val p = parse("""{"profile": {"ageGroup": "under_18", "consent": {"analytics": false, "marketing": false, "research": false}}}""")
        assertEquals("under_18", p.ageGroup)
        assertEquals(WritingPreferences(), p.preferences)
    }

    @Test
    fun `a preference change sends only that preference`() {
        assertEquals("""{"preferences":{"autoCheck":false}}""", gson.toJson(ProfileChange.AutoCheck(false).toRequest()))
        assertEquals("""{"preferences":{"rewriteStyle":"academic"}}""", gson.toJson(ProfileChange.RewriteStyle("academic").toRequest()))
        assertEquals("""{"preferences":{"rewriteStyle":"friendly"}}""", gson.toJson(ProfileChange.RewriteStyle("friendly").toRequest()))
        assertEquals("""{"preferences":{"translateTo":"nepali"}}""", gson.toJson(ProfileChange.TranslateTo("Nepali").toRequest()))
        assertEquals("""{"preferences":{"interfaceLanguage":"bo"}}""", gson.toJson(ProfileChange.InterfaceLanguage("bo").toRequest()))
    }

    @Test
    fun `about-you and consent changes send only that field`() {
        assertEquals("""{"ageGroup":"35_44"}""", gson.toJson(ProfileChange.AgeGroup("35_44").toRequest()))
        assertEquals("""{"country":"NP"}""", gson.toJson(ProfileChange.Country("np").toRequest()))
        assertEquals("""{"region":"Pokhara"}""", gson.toJson(ProfileChange.Region("  Pokhara ").toRequest()))
        assertEquals("""{"writesFor":["school","religious"]}""", gson.toJson(ProfileChange.WritesFor(listOf("school", "religious", "school")).toRequest()))
        assertEquals("""{"writesFor":[]}""", gson.toJson(ProfileChange.WritesFor(emptyList()).toRequest()))
        assertEquals("""{"consent":{"research":true}}""", gson.toJson(ProfileChange.Research(true).toRequest()))
    }

    @Test
    fun `long text is cut to what the server accepts`() {
        val region = ProfileChange.Region("x".repeat(100)).toRequest().region!!
        assertEquals(ProfileChange.MAX_SHORT_TEXT, region.length)
        val voice = ProfileChange.VoiceSample("v".repeat(2000)).toRequest().preferences!!.voiceSample!!
        assertEquals(ProfileChange.MAX_VOICE_SAMPLE, voice.length)
    }

    @Test
    fun `a change applies to the shown profile and keeps the rest`() {
        val before = UserProfile(ageGroup = "18_24", preferences = WritingPreferences(rewriteStyle = "formal", autoCheck = true))
        val after = ProfileChange.AutoCheck(false).applyTo(before)
        assertEquals("18_24", after.ageGroup)
        assertEquals("formal", after.preferences.rewriteStyle)
        assertEquals(false, after.preferences.autoCheck)
        assertEquals(ProfileSection.PREFERENCES, ProfileChange.AutoCheck(false).section)
        assertEquals(ProfileSection.ABOUT, ProfileChange.TibetanLevel("native").section)
        assertEquals(ProfileSection.PRIVACY, ProfileChange.Marketing(true).section)
    }

    @Test
    fun `research switch shows the saved choice for adults and is locked off under 18`() {
        val adult = UserProfile(ageGroup = "25_34", consent = Consent(research = true))
        assertTrue(adult.shownResearch)
        assertFalse(adult.researchLocked)

        val minor = UserProfile(ageGroup = "under_18", consent = Consent(research = true))
        assertFalse(minor.shownResearch)
        assertTrue(minor.researchLocked)

        // No profile yet: off and not locked.
        assertFalse(UserProfile().shownResearch)
        assertFalse(UserProfile().researchLocked)
    }

    @Test
    fun `moving into under-18 switches research off on screen, like the server`() {
        val adult = UserProfile(ageGroup = "25_34", consent = Consent(analytics = true, research = true))
        assertFalse(ProfileChange.AgeGroup("under_18").applyTo(adult).consent.research)
        assertTrue(ProfileChange.AgeGroup("35_44").applyTo(adult).consent.research)
    }

    @Test
    fun `interface language maps to the app language setting`() {
        assertEquals(AppLanguage.ENGLISH, ProfileRepositoryImpl.appLanguageFor("en"))
        assertEquals(AppLanguage.TIBETAN, ProfileRepositoryImpl.appLanguageFor("bo"))
        assertNull(ProfileRepositoryImpl.appLanguageFor(null))
        assertNull(ProfileRepositoryImpl.appLanguageFor("hi"))
        assertEquals("bo", ProfileRepositoryImpl.interfaceLanguageFor(AppLanguage.TIBETAN))
        assertNull(ProfileRepositoryImpl.interfaceLanguageFor(AppLanguage.HINDI))
    }

    @Test
    fun `cached profile survives a Gson round trip`() {
        val p = UserProfile(writesFor = listOf("work"), preferences = WritingPreferences(translateTo = "hindi"), consent = Consent(research = true))
        assertEquals(p, gson.fromJson(gson.toJson(p), UserProfile::class.java))
    }
}
