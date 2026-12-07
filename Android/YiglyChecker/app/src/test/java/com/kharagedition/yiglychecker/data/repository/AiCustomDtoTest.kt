package com.kharagedition.yiglychecker.data.repository

import com.google.gson.Gson
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferencesUpdate
import com.kharagedition.yiglychecker.data.remote.dto.AssistRunRequest
import com.kharagedition.yiglychecker.data.remote.dto.CustomTone
import com.kharagedition.yiglychecker.data.remote.dto.CustomToneRequest
import com.kharagedition.yiglychecker.data.remote.dto.CustomToneResponse
import com.kharagedition.yiglychecker.data.remote.dto.MyAssistant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Bodies for the server's strict schemas (unknown or null keys refused) and the answers' shapes. */
class AiCustomDtoTest {
    private val gson = Gson()
    private fun json(any: Any): JsonObject = gson.toJsonTree(any).asJsonObject

    @Test
    fun `an update sends only the list that changed, and new entries without ids`() {
        val body = json(AiPreferencesUpdate(tones = listOf(CustomTone(name = "Customers", instruction = "polite"))))
        assertEquals(setOf("tones"), body.keySet())
        val tone = body.getAsJsonArray("tones")[0].asJsonObject
        assertEquals(setOf("name", "instruction"), tone.keySet())
    }

    @Test
    fun `an own assistant has no presetId key, a preset one has it`() {
        val own = json(MyAssistant(name = "Notes", icon = "pen", instruction = "Write notes."))
        assertFalse(own.has("presetId"))
        assertFalse(own.has("id"))
        val preset = json(MyAssistant(id = "as_1", name = "Caption", icon = "caption", presetId = "caption"))
        assertEquals("caption", preset["presetId"].asString)
        assertEquals("", preset["instruction"].asString)
    }

    @Test
    fun `custom tone and run bodies`() {
        val tone = json(CustomToneRequest("Hi", "tn_1"))
        assertEquals(setOf("text", "toneId", "variations"), tone.keySet())
        assertTrue(json(CustomToneRequest("Hi", "tn_1", fresh = true))["fresh"].asBoolean)
        val run = json(AssistRunRequest("Hi", assistantId = "as_1"))
        assertEquals(setOf("text", "assistantId", "language"), run.keySet())
    }

    @Test
    fun `the GET answer parses, and missing fields read as empty`() {
        val full = gson.fromJson(
            """{"tones":[{"id":"tn_1","name":"Customers","instruction":"polite"}],"grammarNotes":"British spelling",
               "assistants":[{"id":"as_1","name":"Caption","icon":"caption","instruction":"","presetId":"caption"}],
               "limits":{"tones":10,"toneName":30,"instruction":300,"grammarNotes":300,"assistants":20,"assistantName":30,"assistantInstruction":500},
               "premium":false}""",
            AiPreferences::class.java
        ).normalized()
        assertEquals("tn_1", full.toneList.single().id)
        assertEquals("caption", full.assistantList.single().presetId)
        assertEquals(500, full.limitsOrDefault.assistantInstruction)
        assertFalse(full.premium)

        val empty = gson.fromJson("""{"premium":true}""", AiPreferences::class.java).normalized()
        assertTrue(empty.isEmpty)
        assertEquals(20, empty.limitsOrDefault.assistants)
    }

    @Test
    fun `the custom tone answer parses`() {
        val r = gson.fromJson("""{"original":"Hi","tone":"Customers","toneId":"tn_1","language":"en","variations":["a","b","c"]}""", CustomToneResponse::class.java)
        assertEquals(listOf("a", "b", "c"), r.variations)
    }
}
