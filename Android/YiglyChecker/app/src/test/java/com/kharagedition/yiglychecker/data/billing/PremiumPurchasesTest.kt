package com.kharagedition.yiglychecker.data.billing

import org.junit.Assert.assertEquals
import org.junit.Test

class PremiumPurchasesTest {

    @Test
    fun `the obfuscated account id is the same sha256 hex the server computes`() {
        // Node: createHash('sha256').update('u1').digest('hex')
        assertEquals("bb82030dbc2bcaba32a90bf2e207a84a856fc5f033b77c480836ab6f77f40f19", sha256Hex("u1"))
        assertEquals("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", sha256Hex(""))
    }

    @Test
    fun `server errors map to what the page says`() {
        assertEquals(VerifyOutcome.OtherAccount, outcomeForError(409, "PURCHASE_OTHER_ACCOUNT"))
        assertEquals(VerifyOutcome.Invalid, outcomeForError(400, "INVALID_PURCHASE"))
        assertEquals(VerifyOutcome.TryLater, outcomeForError(503, "BILLING_UNAVAILABLE"))
        assertEquals(VerifyOutcome.TryLater, outcomeForError(429, null))
        assertEquals(VerifyOutcome.TryLater, outcomeForError(500, null))
    }
}
