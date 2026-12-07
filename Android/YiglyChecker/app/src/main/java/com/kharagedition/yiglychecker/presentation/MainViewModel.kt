package com.kharagedition.yiglychecker.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.billing.PurchaseSync
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.ThemeMode
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class MainViewModel @Inject constructor(
    val appPreferences: AppPreferences,
    private val purchaseSync: PurchaseSync
) : ViewModel() {
    val themeModeFlow: StateFlow<ThemeMode> = appPreferences.themeModeFlow

    /** Once per app start when signed in: confirm paid Play purchases the server has not seen (PurchaseSync). */
    fun syncPurchases() {
        viewModelScope.launch { runCatching { purchaseSync.run() } }
    }
}
