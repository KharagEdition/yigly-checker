package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.repository.ProfileRepositoryImpl.Companion.languageAfterRefresh
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Regression: a Tibetan user was switched back to English "by itself". The sign-in screen's
 * choice never reached the account, so the next profile refresh copied the account's "en" over it.
 */
class LanguageAfterRefreshTest {

    @Test
    fun signInScreenChoiceIsSentToTheAccountInsteadOfReplaced() {
        assertEquals(AppLanguage.TIBETAN to "bo", languageAfterRefresh(AppLanguage.TIBETAN, "en", deviceChoiceUnsynced = true))
    }

    @Test
    fun nothingToSendWhenTheAccountAlreadyAgrees() {
        assertEquals(AppLanguage.TIBETAN to null, languageAfterRefresh(AppLanguage.TIBETAN, "bo", deviceChoiceUnsynced = true))
    }

    @Test
    fun theAccountWinsOtherwise() {
        // Picked on another device or on the web: this device follows.
        assertEquals(AppLanguage.TIBETAN to null, languageAfterRefresh(AppLanguage.ENGLISH, "bo", deviceChoiceUnsynced = false))
        assertEquals(AppLanguage.ENGLISH to null, languageAfterRefresh(AppLanguage.TIBETAN, "en", deviceChoiceUnsynced = false))
    }

    @Test
    fun hindiIsKeptBecauseTheAccountCannotStoreIt() {
        assertEquals(AppLanguage.HINDI to null, languageAfterRefresh(AppLanguage.HINDI, "en", deviceChoiceUnsynced = false))
        assertEquals(AppLanguage.HINDI to null, languageAfterRefresh(AppLanguage.HINDI, "en", deviceChoiceUnsynced = true))
    }

    @Test
    fun noAccountValueKeepsTheDevice() {
        assertEquals(AppLanguage.TIBETAN to null, languageAfterRefresh(AppLanguage.TIBETAN, null, deviceChoiceUnsynced = false))
    }
}
