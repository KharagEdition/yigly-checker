package com.kharagedition.yiglychecker.presentation.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.WordAllowance
import com.kharagedition.yiglychecker.domain.model.allowanceCount
import com.kharagedition.yiglychecker.domain.model.formatCount
import com.kharagedition.yiglychecker.domain.model.formatResetAt

/** "Free", "Starter" or "Premium". */
@Composable
fun planName(plan: Plan): String = stringResource(
    when (plan) {
        Plan.FREE -> R.string.s_plan_free
        Plan.STARTER -> R.string.s_plan_starter
        Plan.PREMIUM -> R.string.s_plan_premium
    }
)

/** "Free plan", "Starter plan", "Premium plan". */
@Composable
fun planLabel(plan: Plan): String = stringResource(R.string.s_plan_label, planName(plan))

/**
 * Word usage in one line: "4,700 of 5,000 words left today", "48,200 of 200,000 words used this month",
 * or "Unlimited words".
 */
@Composable
fun wordUsageText(quota: UserQuota): String {
    val limit = quota.limitWords
    if (quota.isUnlimited() || limit == null) return stringResource(R.string.s_unlimited_words)
    return when (quota.period) {
        UsagePeriod.DAY -> stringResource(
            R.string.s_words_left_today,
            formatCount(quota.remainingWords ?: (limit - quota.usedWords).coerceAtLeast(0)),
            formatCount(limit)
        )
        UsagePeriod.MONTH -> stringResource(R.string.s_words_used_month, formatCount(quota.usedWords), formatCount(limit))
    }
}

/**
 * The new plans' meter in one line: "≈ 3,800 English words and 600 Tibetan syllables left" ("or" when one
 * allowance serves both languages). Tibetan digits in Tibetan.
 */
@Composable
fun allowanceLeftText(allowance: WordAllowance): String {
    val locale = LocalConfiguration.current.locales[0]
    return stringResource(
        if (allowance.shared) R.string.s_allowance_left_or else R.string.s_allowance_left_and,
        allowanceCount(allowance.englishWordsLeft, locale),
        allowanceCount(allowance.tibetanSyllablesLeft, locale)
    )
}

/**
 * The words left for Rewrite/Tone, Translate and Write: "Rewrite, Translate, Write: 160 of 200 words
 * left today". Null when the plan has no separate allowance for them.
 */
@Composable
fun wordExtrasText(quota: UserQuota): String? {
    val e = quota.extras?.takeIf { it.limit > 0 } ?: return null
    val left = if (quota.extrasUsedUp()) 0 else e.remaining.coerceIn(0, e.limit)
    return stringResource(R.string.s_extras_left_today, formatCount(left), formatCount(e.limit))
}

/** "Resets at 5:30 AM" (daily plans) or "Resets on Dec 1, 2026" (monthly); null when unknown. */
@Composable
fun wordResetText(quota: UserQuota): String? {
    val locale = LocalConfiguration.current.locales[0]
    val formatted = formatResetAt(quota.resetAt, quota.period, locale) ?: return null
    return when (quota.period) {
        UsagePeriod.DAY -> stringResource(R.string.s_resets_at_time, formatted)
        UsagePeriod.MONTH -> stringResource(R.string.s_resets_on_date, formatted)
    }
}
