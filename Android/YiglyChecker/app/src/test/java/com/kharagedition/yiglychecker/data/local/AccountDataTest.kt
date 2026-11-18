package com.kharagedition.yiglychecker.data.local

import com.kharagedition.yiglychecker.data.feedback.WorkingText
import io.mockk.mockk
import io.mockk.verify
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** AND-IOS-7: signing out forgets every per-account cache on the device. */
class AccountDataTest {

    @Test
    fun `clear forgets documents, stats, plan, profile and the editor's text`() {
        val prefs: AppPreferences = mockk(relaxed = true)
        WorkingText.current = "my private draft"

        AccountData.clear(prefs)

        verify { prefs.cachedDocuments = null }
        verify { prefs.cachedUserStats = null }
        verify { prefs.cachedQuota = null }
        verify { prefs.cachedProfile = null }
        assertNull(WorkingText.current)
    }

    @Test
    fun `clear tells the keyboard and the floating assistant`() {
        val before = AccountData.signOuts.value
        AccountData.clear(mockk(relaxed = true))
        assertEquals(before + 1, AccountData.signOuts.value)
    }
}
