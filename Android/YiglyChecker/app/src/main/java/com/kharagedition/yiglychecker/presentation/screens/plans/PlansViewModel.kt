package com.kharagedition.yiglychecker.presentation.screens.plans

import android.app.Activity
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.kharagedition.yiglychecker.data.billing.BillingGateway
import com.kharagedition.yiglychecker.data.billing.LaunchOutcome
import com.kharagedition.yiglychecker.data.billing.OwnedPurchase
import com.kharagedition.yiglychecker.data.billing.PurchaseEvent
import com.kharagedition.yiglychecker.data.billing.PurchaseSync
import com.kharagedition.yiglychecker.data.billing.PurchaseVerifier
import com.kharagedition.yiglychecker.data.billing.VerifyOutcome
import com.kharagedition.yiglychecker.domain.model.BillingCycle
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanChoice
import com.kharagedition.yiglychecker.domain.model.buildPlanChoices
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.Locale
import javax.inject.Inject

/** A one-line result shown under the button. */
enum class PlansMessage { PREMIUM_ON, RESTORED, NOTHING_TO_RESTORE, PENDING, OTHER_ACCOUNT, TRY_LATER, UNAVAILABLE, FAILED, SIGN_IN }

data class PlansUiState(
    val loading: Boolean = true,
    /** Yearly first, then Monthly; empty while loading or when Play returned nothing. */
    val choices: List<PlanChoice> = emptyList(),
    val selected: BillingCycle = BillingCycle.YEARLY,
    /** The account's plan now. Premium shows "You have Premium" instead of the cards. */
    val plan: Plan = Plan.FREE,
    /** Play cannot sell right now (not installed, signed out, products not set up). */
    val unavailable: Boolean = false,
    /** A purchase or restore is running: buttons are off. */
    val busy: Boolean = false,
    val message: PlansMessage? = null
) {
    val selectedChoice: PlanChoice? get() = choices.firstOrNull { it.cycle == selected } ?: choices.firstOrNull()
}

/**
 * The in-app price page (plan item P0, docs/billing/PLAY-BILLING-POLICY.md): loads Premium's offers
 * from Google Play, opens Play's purchase sheet, and sends every purchase token to the server, which
 * checks it with Google before Premium turns on. Nothing here decides the plan.
 */
@HiltViewModel
class PlansViewModel @Inject constructor(
    private val billing: BillingGateway,
    private val verifier: PurchaseVerifier,
    private val sync: PurchaseSync
) : ViewModel() {

    private val _state = MutableStateFlow(PlansUiState())
    val state: StateFlow<PlansUiState> = _state.asStateFlow()

    /** True while the result of a Restore (not a new purchase) is being handled. */
    private var restoring = false

    init {
        viewModelScope.launch { billing.purchaseEvents.collect(::onPurchaseEvent) }
        load()
    }

    fun load() {
        _state.update { it.copy(loading = true, unavailable = false, message = null) }
        viewModelScope.launch {
            val plan = verifier.currentPlan()
            val offers = billing.loadOffers()
            val choices = offers.getOrNull()?.let { buildPlanChoices(it, Locale.getDefault()) }.orEmpty()
            _state.update {
                it.copy(
                    loading = false,
                    plan = plan,
                    choices = choices,
                    unavailable = plan != Plan.PREMIUM && choices.isEmpty(),
                    selected = if (choices.any { c -> c.cycle == it.selected }) it.selected else choices.firstOrNull()?.cycle ?: it.selected
                )
            }
            // A purchase whose check never reached the server (no connection, app closed) is finished here.
            if (plan != Plan.PREMIUM && sync.run()) _state.update { it.copy(plan = Plan.PREMIUM) }
        }
    }

    fun select(cycle: BillingCycle) = _state.update { it.copy(selected = cycle, message = null) }

    fun buy(activity: Activity) {
        val s = _state.value
        val choice = s.selectedChoice ?: return
        if (s.busy) return
        val accountId = verifier.obfuscatedAccountId()
        if (accountId == null) {
            _state.update { it.copy(message = PlansMessage.SIGN_IN) }
            return
        }
        restoring = false
        _state.update { it.copy(busy = true, message = null) }
        viewModelScope.launch {
            when (billing.launchPurchase(activity, choice.offerToken, accountId)) {
                LaunchOutcome.OPENED -> Unit // the result comes as a purchase event
                LaunchOutcome.UNAVAILABLE -> _state.update { it.copy(busy = false, message = PlansMessage.UNAVAILABLE) }
                LaunchOutcome.FAILED -> _state.update { it.copy(busy = false, message = PlansMessage.FAILED) }
            }
        }
    }

    fun restore() {
        if (_state.value.busy) return
        restoring = true
        _state.update { it.copy(busy = true, message = null) }
        viewModelScope.launch {
            val owned = billing.ownedPurchases()
            val purchases = owned.getOrNull()
            when {
                purchases == null -> finish(PlansMessage.UNAVAILABLE)
                purchases.isEmpty() -> finish(PlansMessage.NOTHING_TO_RESTORE)
                else -> confirm(purchases)
            }
        }
    }

    fun dismissMessage() = _state.update { it.copy(message = null) }

    private suspend fun onPurchaseEvent(event: PurchaseEvent) {
        when (event) {
            is PurchaseEvent.Updated -> confirm(event.purchases)
            PurchaseEvent.Cancelled -> _state.update { it.copy(busy = false) }
            // Play already has Premium for this Google account: attach it to this Yigly account.
            PurchaseEvent.AlreadyOwned -> {
                restoring = true
                val purchases = billing.ownedPurchases().getOrNull().orEmpty()
                if (purchases.isEmpty()) finish(PlansMessage.TRY_LATER) else confirm(purchases)
            }
            is PurchaseEvent.Failed -> finish(PlansMessage.FAILED)
        }
    }

    /** Sends paid purchases to the server; reports the best result. */
    private suspend fun confirm(purchases: List<OwnedPurchase>) {
        _state.update { it.copy(busy = true) }
        val paid = purchases.filter { it.purchased }
        if (paid.isEmpty()) {
            finish(if (purchases.isNotEmpty()) PlansMessage.PENDING else if (restoring) PlansMessage.NOTHING_TO_RESTORE else PlansMessage.FAILED)
            return
        }
        val outcomes = paid.map { verifier.verify(it.purchaseToken) }
        val message = when {
            outcomes.any { it is VerifyOutcome.Premium } -> {
                verifier.refreshPlan()
                _state.update { it.copy(plan = Plan.PREMIUM) }
                if (restoring) PlansMessage.RESTORED else PlansMessage.PREMIUM_ON
            }
            outcomes.any { it is VerifyOutcome.OtherAccount } -> PlansMessage.OTHER_ACCOUNT
            outcomes.any { it is VerifyOutcome.TryLater } -> PlansMessage.TRY_LATER
            restoring -> PlansMessage.NOTHING_TO_RESTORE
            else -> PlansMessage.FAILED
        }
        finish(message)
    }

    private fun finish(message: PlansMessage) {
        restoring = false
        _state.update { it.copy(busy = false, message = message) }
    }
}
