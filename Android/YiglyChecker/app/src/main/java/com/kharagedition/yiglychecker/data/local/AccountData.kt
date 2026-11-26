package com.kharagedition.yiglychecker.data.local

import com.kharagedition.yiglychecker.data.feedback.WorkingText
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * What this device keeps for the signed-in account, and forgetting all of it on sign-out, so the
 * next person to sign in on the phone never sees the last account's documents, plan or text.
 *
 * Kept on disk ([AppPreferences]): the document list (titles and text), word stats, the plan and
 * the profile. Kept in memory: the text open in the editor ([WorkingText]) and, in the keyboard
 * and the floating assistant, the text being checked with its results. Those two run in the same
 * process as the app and watch [signOuts] to drop theirs.
 */
object AccountData {
    private val _signOuts = MutableStateFlow(0)

    /** Goes up by one on every sign-out. The keyboard and the floating assistant reset on each change. */
    val signOuts: StateFlow<Int> = _signOuts.asStateFlow()

    private val _signIns = MutableStateFlow(0)

    /** Goes up by one each time the server accepts a sign-in. The personal dictionary syncs on each change. */
    val signIns: StateFlow<Int> = _signIns.asStateFlow()

    /** The account of the last sign-in ([signedIn]); null before one in this process. */
    @Volatile
    var lastSignedIn: String? = null
        private set

    /** The server accepted a sign-in of account [uid] and the tokens are saved. */
    fun signedIn(uid: String?) {
        lastSignedIn = uid
        _signIns.update { it + 1 }
    }

    /** Forgets every per-account cache on this device. Tokens are cleared by the sign-out itself. */
    fun clear(prefs: AppPreferences) {
        prefs.cachedDocuments = null
        prefs.cachedUserStats = null
        prefs.cachedQuota = null
        // Also turns analytics consent off (see the setter).
        prefs.cachedProfile = null
        WorkingText.current = null
        _signOuts.update { it + 1 }
    }
}
