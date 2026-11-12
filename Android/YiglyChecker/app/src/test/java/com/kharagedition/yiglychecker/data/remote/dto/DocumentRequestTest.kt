package com.kharagedition.yiglychecker.data.remote.dto

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The server answers 422 to an empty title; these keep "Save" working for a new draft. */
class DocumentRequestTest {

    @Test
    fun `a new draft without a title is saved as untitled document`() {
        assertEquals("Untitled document", CreateDocumentRequest.of("", "How can we fix this laptop?").title)
        assertEquals("Untitled document", CreateDocumentRequest.of("   ", "text").title)
    }

    @Test
    fun `a title is trimmed and kept to 200 characters`() {
        assertEquals("My letter", CreateDocumentRequest.of("  My letter ", "").title)
        assertEquals(200, CreateDocumentRequest.of("t".repeat(250), "").title.length)
    }

    @Test
    fun `an update with a blank title leaves the title out`() {
        val r = UpdateDocumentRequest.of(" ", "new text")
        assertNull(r.title)
        assertEquals("new text", r.content)
        assertEquals("Notes", UpdateDocumentRequest.of("Notes", "x").title)
    }
}
