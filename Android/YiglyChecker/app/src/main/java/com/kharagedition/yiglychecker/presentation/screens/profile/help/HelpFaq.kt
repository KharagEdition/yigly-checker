package com.kharagedition.yiglychecker.presentation.screens.profile.help

import androidx.annotation.StringRes
import com.kharagedition.yiglychecker.R

/** One question in Help and support, folded until tapped. */
data class FaqEntry(@StringRes val question: Int, @StringRes val answer: Int)

/**
 * The questions Help and support shows, in order. [premium] answers the most common paid-user emails
 * (docs/design/KEYBOARD-FEATURE-PLAN.md, H3); its billing answers must match the Play Billing price
 * page (P0): payments by Google Play, "Upgrade" opens that page, Restore purchase lives there.
 */
object HelpFaq {
    val general = listOf(
        FaqEntry(R.string.faq_q1, R.string.faq_a1),
        FaqEntry(R.string.faq_q2, R.string.faq_a2),
        FaqEntry(R.string.faq_q3, R.string.faq_a3),
    )

    val premium = listOf(
        FaqEntry(R.string.h_faq_includes_q, R.string.h_faq_includes_a),
        FaqEntry(R.string.h_faq_payment_q, R.string.h_faq_payment_a),
        FaqEntry(R.string.h_faq_desktop_q, R.string.h_faq_desktop_a),
        FaqEntry(R.string.h_faq_change_plan_q, R.string.h_faq_change_plan_a),
        FaqEntry(R.string.h_faq_restore_q, R.string.h_faq_restore_a),
    )

    /** Subject of the support email, so support can tell Android mail apart (iOS uses "Yigly Checker for iOS"). */
    const val SUPPORT_SUBJECT = "Yigly Checker for Android"
}
