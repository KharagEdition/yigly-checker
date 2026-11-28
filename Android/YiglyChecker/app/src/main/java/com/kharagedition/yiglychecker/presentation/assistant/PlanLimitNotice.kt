package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.domain.model.FREE_EXTRAS_WORDS
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanLimitError
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.formatCount
import com.kharagedition.yiglychecker.domain.model.formatFairUseResetAt
import com.kharagedition.yiglychecker.domain.model.formatResetAt
import com.kharagedition.yiglychecker.presentation.components.planName

@Composable
fun planLimitTitle(error: PlanLimitError): String = stringResource(
    when (error) {
        is PlanLimitError.TextTooLong -> R.string.a_too_long_title
        is PlanLimitError.WordLimitReached -> R.string.a_quota_title
        is PlanLimitError.ExtrasLimitReached -> R.string.a_extras_title
        is PlanLimitError.FairUsePaused -> R.string.a_fair_use_title
    }
)

/** What happened and what to do: shorten the text, wait for the reset, or upgrade. */
@Composable
fun planLimitBody(error: PlanLimitError): String {
    val locale = LocalConfiguration.current.locales[0]
    return when (error) {
        is PlanLimitError.TextTooLong -> stringResource(
            R.string.a_too_long_desc,
            planName(error.plan),
            formatCount(error.maxChars),
            formatCount(error.length)
        )
        is PlanLimitError.ExtrasLimitReached -> stringResource(
            R.string.a_extras_desc,
            planName(error.plan ?: Plan.FREE),
            formatCount(error.limit ?: FREE_EXTRAS_WORDS)
        )
        // Local strings, not the server's English message; the time is in the device's clock.
        is PlanLimitError.FairUsePaused -> formatFairUseResetAt(error.resetAt, locale)
            ?.let { stringResource(R.string.a_fair_use_paused_until, it) }
            ?: stringResource(R.string.a_fair_use_paused_no_time)
        is PlanLimitError.WordLimitReached -> {
            val limit = error.limit
            val period = error.period
            when {
                // Servers before rolling fair use (PR #295) stopped Premium at a daily cap, without a scope.
                limit == null && error.plan == Plan.PREMIUM -> stringResource(R.string.a_fair_use_desc)
                limit == null || period == null -> stringResource(R.string.a_quota_desc)
                else -> {
                    val reset = formatResetAt(error.resetAt, period, locale)
                    when (period) {
                        UsagePeriod.DAY ->
                            if (reset != null) stringResource(R.string.a_quota_desc_day, formatCount(limit), reset)
                            else stringResource(R.string.a_quota_desc_day_no_time, formatCount(limit))
                        UsagePeriod.MONTH ->
                            if (reset != null) stringResource(R.string.a_quota_desc_month, formatCount(limit), reset)
                            else stringResource(R.string.a_quota_desc_month_no_date, formatCount(limit))
                    }
                }
            }
        }
    }
}

/** Upgrading helps unless the account is already on Premium. */
fun PlanLimitError.canUpgrade(): Boolean = when (this) {
    is PlanLimitError.TextTooLong -> plan != Plan.PREMIUM
    is PlanLimitError.WordLimitReached -> plan != Plan.PREMIUM
    is PlanLimitError.ExtrasLimitReached -> plan != Plan.PREMIUM
    // Fair use only applies to Premium, the top plan: nothing to upgrade to.
    is PlanLimitError.FairUsePaused -> false
}

/**
 * A notice card for the Rewrite, Humanize and Translate tabs: why the plan refused, and Upgrade.
 * When Rewrite/Translate/Write are locked for the day it shows a lock and one sentence.
 */
@Composable
fun PlanLimitNotice(error: PlanLimitError, onUpgrade: () -> Unit, modifier: Modifier = Modifier) {
    val locked = error is PlanLimitError.ExtrasLimitReached
    NoticeCard(
        icon = if (locked) Icons.Filled.Lock else Icons.Filled.Info,
        title = if (locked) null else planLimitTitle(error),
        body = planLimitBody(error),
        modifier = modifier,
        actionLabel = if (error.canUpgrade()) stringResource(R.string.a_upgrade) else null,
        onAction = onUpgrade
    )
}
