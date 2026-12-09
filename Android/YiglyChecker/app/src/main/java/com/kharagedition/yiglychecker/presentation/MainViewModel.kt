package com.kharagedition.yiglychecker.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.billing.PurchaseSync
import dagger.Lazy
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.ThemeMode
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class MainViewModel @Inject constructor(
    val appPreferences: AppPreferences,
    // Lazy: while billing is off, nothing that touches Google Play is even created.
    private val purchaseSync: Lazy<PurchaseSync>
) : ViewModel() {
    val themeModeFlow: StateFlow<ThemeMode> = appPreferences.themeModeFlow

    /**
     * Once per app start when signed in: confirm paid Play purchases the server has not seen
     * (PurchaseSync). Does nothing while Play billing is off (BuildConfig.PLAY_BILLING_ENABLED).
     */
    fun syncPurchases(billingEnabled: Boolean = BuildConfig.PLAY_BILLING_ENABLED) {
        if (!billingEnabled) return
        viewModelScope.launch { runCatching { purchaseSync.get().run() } }
    }
}
