package com.kharagedition.yiglychecker.data.referral

import android.content.Context
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerStateListener
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.suspendCancellableCoroutine
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume

/** Play's install referrer: the `referrer` part of the Play link the app was installed from. */
interface InstallReferrerSource {
    /** Null when there is none or Play cannot be asked. */
    suspend fun referrer(): String?
}

@Singleton
class PlayInstallReferrer @Inject constructor(@ApplicationContext private val context: Context) : InstallReferrerSource {
    override suspend fun referrer(): String? = suspendCancellableCoroutine { cont ->
        val client = InstallReferrerClient.newBuilder(context).build()
        val finish = { value: String? ->
            runCatching { client.endConnection() }
            if (cont.isActive) cont.resume(value)
        }
        runCatching {
            client.startConnection(object : InstallReferrerStateListener {
                override fun onInstallReferrerSetupFinished(responseCode: Int) {
                    val value = if (responseCode == InstallReferrerClient.InstallReferrerResponse.OK) {
                        runCatching { client.installReferrer.installReferrer }.getOrNull()
                    } else null
                    finish(value)
                }

                override fun onInstallReferrerServiceDisconnected() = finish(null)
            })
        }.onFailure { finish(null) }
        cont.invokeOnCancellation { runCatching { client.endConnection() } }
    }
}

/** A code waiting to be sent: from the install link, kept until the server accepts or refuses it. */
interface PendingInviteStore {
    var installChecked: Boolean
    var pendingCode: String?
}

@Singleton
class PrefsPendingInviteStore @Inject constructor(@ApplicationContext context: Context) : PendingInviteStore {
    private val prefs = context.getSharedPreferences("referral", Context.MODE_PRIVATE)
    override var installChecked: Boolean
        get() = prefs.getBoolean("install_checked", false)
        set(v) = prefs.edit().putBoolean("install_checked", v).apply()
    override var pendingCode: String?
        get() = prefs.getString("pending_code", null)
        set(v) = prefs.edit().putString("pending_code", v).apply()
}

/**
 * After sign-in: reads the install referrer once, and sends an invite code from it to the server.
 * A code that cannot work (not found, own code, too old, …) is dropped; a code waiting for email
 * verification or a connection is tried again on the next start.
 */
@Singleton
class InviteAutoClaim @Inject constructor(
    private val installReferrer: InstallReferrerSource,
    private val referral: ReferralSource,
    private val store: PendingInviteStore
) {
    /** Returns what the server said, or null when there was nothing to send. */
    suspend fun run(): ClaimOutcome? {
        if (!store.installChecked) {
            inviteCodeFromReferrer(installReferrer.referrer())?.let { store.pendingCode = it }
            store.installChecked = true
        }
        val code = store.pendingCode ?: return null
        val outcome = referral.claim(code)
        if (outcome != ClaimOutcome.TRY_LATER && outcome != ClaimOutcome.NOT_VERIFIED) store.pendingCode = null
        return outcome
    }
}
