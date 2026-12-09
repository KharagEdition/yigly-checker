package com.kharagedition.yiglychecker.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.billing.PurchaseSync
import dagger.Lazy
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.referral.InviteAutoClaim
import com.kharagedition.yiglychecker.data.local.ThemeMode
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class MainViewModel @Inject constructor(
    val appPreferences: AppPreferences,
    // Lazy: while billing or invites are off, nothing that touches Google Play is even created.
    private val purchaseSync: Lazy<PurchaseSync>,
    private val inviteAutoClaim: Lazy<InviteAutoClaim>
) : ViewModel() {
    val themeModeFlow: StateFlow<ThemeMode> = appPreferences.themeModeFlow

    /**
     * Once per app start when signed in: confirm paid Play purchases the server has not seen
     * (PurchaseSync), and send an invite code from the Play link this app was installed from
     * (docs/billing/REFERRAL.md). Each does nothing while its flag is off (both off by default).
     */
    fun syncPurchases(
        billingEnabled: Boolean = BuildConfig.PLAY_BILLING_ENABLED,
        referralEnabled: Boolean = BuildConfig.REFERRAL_ENABLED
    ) {
        if (billingEnabled) viewModelScope.launch { runCatching { purchaseSync.get().run() } }
        // The invite card lives on the price page, so invites need billing on too.
        if (billingEnabled && referralEnabled) viewModelScope.launch { runCatching { inviteAutoClaim.get().run() } }
    }
}
