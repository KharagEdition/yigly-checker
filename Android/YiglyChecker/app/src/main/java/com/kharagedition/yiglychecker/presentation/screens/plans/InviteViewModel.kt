package com.kharagedition.yiglychecker.presentation.screens.plans

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.billing.PurchaseVerifier
import com.kharagedition.yiglychecker.data.referral.ClaimOutcome
import com.kharagedition.yiglychecker.data.referral.ReferralInfo
import com.kharagedition.yiglychecker.data.referral.ReferralSource
import com.kharagedition.yiglychecker.data.referral.normalizeInviteCode
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class InviteUiState(
    /** Null while loading, or when invites are off, signed out or offline: the card is hidden. */
    val info: ReferralInfo? = null,
    val codeInput: String = "",
    val busy: Boolean = false,
    /** The server's answer to the last code typed; CLAIMED shows the success line. */
    val outcome: ClaimOutcome? = null,
    /** The typed text cannot be a code (checked on the phone before asking the server). */
    val badCode: Boolean = false
)

/** The invite card on the price page (plan item B3, docs/billing/REFERRAL.md). */
@HiltViewModel
class InviteViewModel @Inject constructor(
    private val referral: ReferralSource,
    private val verifier: PurchaseVerifier
) : ViewModel() {

    private val _state = MutableStateFlow(InviteUiState())
    val state: StateFlow<InviteUiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch { _state.update { it.copy(info = referral.info()) } }
    }

    fun onCodeChange(text: String) {
        _state.update { it.copy(codeInput = text.take(16), badCode = false, outcome = null) }
    }

    fun claim() {
        val code = normalizeInviteCode(_state.value.codeInput)
        if (code == null) {
            _state.update { it.copy(badCode = true, outcome = null) }
            return
        }
        if (_state.value.busy) return
        _state.update { it.copy(busy = true, outcome = null) }
        viewModelScope.launch {
            val outcome = referral.claim(code)
            if (outcome == ClaimOutcome.CLAIMED) verifier.refreshPlan()
            val info = if (outcome == ClaimOutcome.CLAIMED) referral.info() ?: _state.value.info else _state.value.info
            _state.update {
                it.copy(
                    busy = false,
                    outcome = outcome,
                    info = info,
                    codeInput = if (outcome == ClaimOutcome.CLAIMED) "" else it.codeInput
                )
            }
        }
    }
}
