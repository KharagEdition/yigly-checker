package com.kharagedition.yiglychecker.presentation.screens.plans

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.domain.model.BillingCycle
import com.kharagedition.yiglychecker.domain.model.IsoPeriod
import com.kharagedition.yiglychecker.domain.model.PREMIUM_PRODUCT_ID
import com.kharagedition.yiglychecker.domain.model.PeriodUnit
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanChoice
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.utils.AppConstant

/** Play's own page where people see and cancel their subscriptions. */
private fun manageUrl(packageName: String) =
    "https://play.google.com/store/account/subscriptions?sku=$PREMIUM_PRODUCT_ID&package=$packageName"

/**
 * The price page (plan item P0). Prices come only from Google Play; the words follow Play's
 * Subscriptions policy: price, how often, auto-renewal and how to cancel, before the button
 * (docs/billing/PLAY-BILLING-POLICY.md §5). Never says "Unlimited"; no counts, ratings or timers.
 */
@Composable
fun PlansScreen(onBack: () -> Unit, onHelp: () -> Unit, viewModel: PlansViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    val uri = LocalUriHandler.current
    var sheet by remember { mutableStateOf<Feature?>(null) }

    BwTheme {
        Column(
            Modifier
                .fillMaxSize()
                .background(bw.paper)
                .navigationBarsPadding()
        ) {
            PlansTopBar(onBack = onBack, onHelp = onHelp)
            when {
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = bw.ink)
                }
                else -> Column(
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        stringResource(R.string.plans_heading),
                        fontSize = 20.sp,
                        lineHeight = 26.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = bw.ink,
                        modifier = Modifier.semantics { heading() }
                    )
                    Text(stringResource(R.string.plans_sub), fontSize = 15.sp, lineHeight = 21.sp, color = bw.ink2)

                    if (state.plan == Plan.PREMIUM) {
                        HavePremiumCard(onManage = { uri.openUri(manageUrl(context.packageName)) })
                    } else if (state.unavailable) {
                        UnavailableCard(onRetry = viewModel::load)
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            state.choices.forEach { choice ->
                                PlanCard(
                                    choice = choice,
                                    selected = choice.cycle == state.selectedChoice?.cycle,
                                    onClick = { viewModel.select(choice.cycle) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }

                    FeatureRows(onOpen = { sheet = it })

                    if (state.plan != Plan.PREMIUM && !state.unavailable) {
                        state.selectedChoice?.let { choice ->
                            Text(billingLine(choice), fontSize = 13.sp, lineHeight = 18.sp, color = bw.ink2)
                            PrimaryButton(
                                text = buttonText(choice),
                                onClick = { context.findActivity()?.let(viewModel::buy) },
                                enabled = !state.busy,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    if (state.busy) {
                        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = bw.ink, strokeWidth = 2.dp, modifier = Modifier.height(24.dp))
                        }
                    }
                    state.message?.let { MessageText(it) }

                    // Invite a friend (B3): only when the referral flag is on (off by default), and then
                    // hidden when the server has no invite info.
                    if (BuildConfig.REFERRAL_ENABLED) InviteCard(onClaimed = viewModel::load)

                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        LinkText(stringResource(R.string.plans_terms)) { uri.openUri(AppConstant.YiglyTOSURL) }
                        Text("·", color = bw.ink3, modifier = Modifier.padding(horizontal = 4.dp))
                        LinkText(stringResource(R.string.plans_privacy)) { uri.openUri(AppConstant.YiglyPrivacyPolicy) }
                        if (state.plan != Plan.PREMIUM) {
                            Text("·", color = bw.ink3, modifier = Modifier.padding(horizontal = 4.dp))
                            LinkText(stringResource(R.string.plans_restore), enabled = !state.busy, onClick = viewModel::restore)
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
        sheet?.let { FeatureSheet(it, onDismiss = { sheet = null }) }
    }
}

@Composable
private fun PlansTopBar(onBack: () -> Unit, onHelp: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .heightIn(min = 56.dp)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.p_back), tint = bw.ink)
        }
        Text(
            stringResource(R.string.plans_title),
            fontSize = 22.sp,
            lineHeight = 28.sp,
            fontWeight = FontWeight.SemiBold,
            color = bw.ink,
            modifier = Modifier
                .weight(1f)
                .semantics { heading() }
        )
        IconButton(onClick = onHelp) {
            Icon(Icons.AutoMirrored.Filled.HelpOutline, contentDescription = stringResource(R.string.plans_help), tint = bw.ink)
        }
    }
}

@Composable
private fun PlanCard(choice: PlanChoice, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val yearly = choice.cycle == BillingCycle.YEARLY
    Column(
        modifier
            .clip(CardShape)
            .background(bw.panel)
            .border(if (selected) 2.dp else 1.dp, if (selected) MaterialTheme.colorScheme.primary else bw.line, CardShape)
            .selectable(selected = selected, onClick = onClick, role = Role.RadioButton)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(
            stringResource(if (yearly) R.string.plans_yearly else R.string.plans_monthly),
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = bw.ink
        )
        // The full price is always the headline (Play policy: a yearly plan is not shown mainly as a monthly price).
        Text(choice.fullPrice.formattedPrice, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = bw.ink)
        Text(stringResource(if (yearly) R.string.plans_a_year else R.string.plans_a_month), fontSize = 13.sp, color = bw.ink2)
        choice.perMonth?.let { Text(stringResource(R.string.plans_per_month_of_yearly, it), fontSize = 13.sp, color = bw.ink2) }
        choice.savingPercent?.let {
            Text(
                stringResource(R.string.plans_save, it),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(MaterialTheme.colorScheme.primaryContainer)
                    .padding(horizontal = 8.dp, vertical = 2.dp)
            )
        }
        choice.intro?.let { Text(introText(choice), fontSize = 13.sp, color = bw.ink) }
    }
}

@Composable
private fun HavePremiumCard(onManage: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(stringResource(R.string.plans_have_premium), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = bw.ink)
        Text(stringResource(R.string.plans_have_premium_body), fontSize = 13.sp, lineHeight = 18.sp, color = bw.ink2)
        SecondaryButton(text = stringResource(R.string.plans_manage), onClick = onManage)
    }
}

@Composable
private fun UnavailableCard(onRetry: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(stringResource(R.string.plans_unavailable), fontSize = 15.sp, lineHeight = 21.sp, color = bw.ink)
        SecondaryButton(text = stringResource(R.string.plans_retry), onClick = onRetry)
    }
}

/** The three things Premium adds; each opens a sheet with a few plain lines. */
internal enum class Feature(val title: Int, val description: Int, val lines: Int) {
    AI_WORDS(R.string.plans_f_ai_title, R.string.plans_f_ai_desc, R.array.plans_f_ai_lines),
    HUMANIZE(R.string.plans_f_humanize_title, R.string.plans_f_humanize_desc, R.array.plans_f_humanize_lines),
    DICTIONARY(R.string.plans_f_dictionary_title, R.string.plans_f_dictionary_desc, R.array.plans_f_dictionary_lines)
}

@Composable
private fun FeatureRows(onOpen: (Feature) -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(horizontal = 16.dp, vertical = 4.dp)
    ) {
        Feature.entries.forEachIndexed { i, f ->
            if (i > 0) HorizontalDivider(color = bw.line)
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable { onOpen(f) }
                    .heightIn(min = 52.dp)
                    .padding(vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(f.title), fontSize = 15.sp, color = bw.ink)
                    Text(stringResource(f.description), fontSize = 13.sp, color = bw.ink2)
                }
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = bw.ink3)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeatureSheet(feature: Feature, onDismiss: () -> Unit) {
    val lines = LocalContext.current.resources.getStringArray(feature.lines)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = bw.panel,
        shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp)
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                stringResource(feature.title),
                fontSize = 20.sp,
                fontWeight = FontWeight.SemiBold,
                color = bw.ink,
                modifier = Modifier.semantics { heading() }
            )
            lines.forEach { Text("• $it", fontSize = 15.sp, lineHeight = 21.sp, color = bw.ink) }
        }
    }
}

@Composable
private fun LinkText(text: String, enabled: Boolean = true, onClick: () -> Unit) {
    TextButton(onClick = onClick, enabled = enabled, shape = BwSmallShape) {
        Text(text, fontSize = 13.sp, color = if (enabled) MaterialTheme.colorScheme.primary else bw.ink3)
    }
}

@Composable
private fun MessageText(message: PlansMessage) {
    val text = stringResource(
        when (message) {
            PlansMessage.PREMIUM_ON -> R.string.plans_msg_on
            PlansMessage.RESTORED -> R.string.plans_msg_restored
            PlansMessage.NOTHING_TO_RESTORE -> R.string.plans_msg_nothing
            PlansMessage.PENDING -> R.string.plans_msg_pending
            PlansMessage.OTHER_ACCOUNT -> R.string.plans_msg_other_account
            PlansMessage.TRY_LATER -> R.string.plans_msg_later
            PlansMessage.UNAVAILABLE -> R.string.plans_unavailable
            PlansMessage.FAILED -> R.string.plans_msg_failed
            PlansMessage.SIGN_IN -> R.string.plans_msg_sign_in
        }
    )
    Text(text, fontSize = 15.sp, lineHeight = 21.sp, color = bw.ink, modifier = Modifier.fillMaxWidth())
}

/** "a month" / "a year" for a plan. */
@Composable
private fun perCycle(choice: PlanChoice): String =
    stringResource(if (choice.cycle == BillingCycle.YEARLY) R.string.plans_a_year else R.string.plans_a_month)

/** "3 months", "1 year", "7 days" for an intro phase's whole length. */
@Composable
private fun durationText(period: IsoPeriod): String = when (period.unit) {
    PeriodUnit.DAY -> pluralStringResource(R.plurals.plans_days, period.amount, period.amount)
    PeriodUnit.WEEK -> pluralStringResource(R.plurals.plans_weeks, period.amount, period.amount)
    PeriodUnit.MONTH -> pluralStringResource(R.plurals.plans_months, period.amount, period.amount)
    PeriodUnit.YEAR -> pluralStringResource(R.plurals.plans_years, period.amount, period.amount)
}

private fun introLength(choice: PlanChoice): IsoPeriod? {
    val intro = choice.intro ?: return null
    return IsoPeriod.parse(intro.billingPeriod)?.times(intro.cycles)
}

/** The intro offer on a card: "Free for 7 days" or "₹49 for 3 months". */
@Composable
private fun introText(choice: PlanChoice): String {
    val intro = choice.intro ?: return ""
    val length = introLength(choice) ?: return ""
    return if (intro.priceMicros == 0L) stringResource(R.string.plans_intro_free, durationText(length))
    else stringResource(R.string.plans_intro_price, intro.formattedPrice, durationText(length))
}

/** One plain line above the button: what is charged today, how often, and how to cancel. */
@Composable
private fun billingLine(choice: PlanChoice): String {
    val full = choice.fullPrice.formattedPrice
    val per = perCycle(choice)
    val intro = choice.intro
    val length = introLength(choice)
    return when {
        intro != null && length != null && intro.priceMicros == 0L ->
            stringResource(R.string.plans_billing_trial, durationText(length), full, per)
        intro != null && length != null ->
            stringResource(R.string.plans_billing_intro, intro.formattedPrice, durationText(length), full, per)
        else -> stringResource(R.string.plans_billing, full, per)
    }
}

@Composable
private fun buttonText(choice: PlanChoice): String = when {
    choice.intro?.priceMicros == 0L -> stringResource(R.string.plans_button_trial)
    choice.intro != null -> stringResource(R.string.plans_button_intro, choice.intro.formattedPrice)
    else -> stringResource(R.string.plans_button, choice.fullPrice.formattedPrice, perCycle(choice))
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
