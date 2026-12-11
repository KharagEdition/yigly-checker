package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The assistant's error cards showed English bodies in Tibetan mode (audit 2026-11-30). */
class AssistantErrorsTest {

    @Test
    fun theAppsOwnMessagesMapToResources() {
        assertEquals(R.string.a_err_network, AssistantErrors.resourceFor(AssistantErrors.NETWORK))
        assertEquals(R.string.a_err_server, AssistantErrors.resourceFor(AssistantErrors.SERVER_UNREACHABLE))
        assertEquals(R.string.a_err_ai_slow, AssistantErrors.resourceFor(AssistantErrors.AI_SLOW))
        assertEquals(R.string.a_err_sign_in, AssistantErrors.resourceFor(AssistantErrors.SIGN_IN))
        assertEquals(R.string.a_err_generic, AssistantErrors.resourceFor(AssistantErrors.GENERIC))
        assertEquals(R.string.a_err_generic, AssistantErrors.resourceFor("Unknown error occurred"))
        assertEquals(R.string.a_err_generic, AssistantErrors.resourceFor(null))
        assertEquals(R.string.a_err_generic, AssistantErrors.resourceFor(""))
    }

    /** Timeout step 1: the two failure kinds have their own wording. */
    @Test
    fun theTwoFailureKindsHaveTheAgreedEnglishText() {
        assertEquals("Couldn't reach Yigly. Check your connection and try again.", AssistantErrors.NETWORK)
        assertEquals("The AI was slow to answer. Please try again.", AssistantErrors.AI_SLOW)
    }

    @Test
    fun serverTextHasNoResource() {
        assertNull(AssistantErrors.resourceFor("Text is too long for your plan"))
    }

    @Test
    fun registerWordsFromTheServerAreTranslated() {
        assertEquals(R.string.a_register_honorific, AssistantErrors.registerLabel("honorific"))
        assertEquals(R.string.a_register_standard, AssistantErrors.registerLabel("Standard"))
        assertEquals(R.string.a_register_casual, AssistantErrors.registerLabel("casual"))
        assertEquals(R.string.a_register_mixed, AssistantErrors.registerLabel("mixed"))
        assertNull(AssistantErrors.registerLabel("unknown"))
        assertNull(AssistantErrors.registerLabel(""))
        assertNull(AssistantErrors.registerLabel(null))
    }
}
