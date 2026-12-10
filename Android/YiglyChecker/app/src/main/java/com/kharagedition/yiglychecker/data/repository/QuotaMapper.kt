package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.remote.dto.AllowanceDto
import com.kharagedition.yiglychecker.data.remote.dto.Quota
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.WordAllowance
import com.kharagedition.yiglychecker.domain.model.WordExtras

/** What old servers send as the "daily tokens" of an unlimited account. */
private const val LEGACY_UNLIMITED = 999_999_999

/**
 * Maps GET /v1/user/quota to [UserQuota]. Reads `plan`, `unlimited` and `words` (with the optional
 * `words.extras`); falls back to
 * the old token-named fields (`tier`, `used.totalTokens`, `limits.dailyTokens`, ...) only when
 * `words` is missing.
 */
fun Quota.toUserQuota(): UserQuota {
    val plan = Plan.fromString(plan ?: tier)
    val w = words
    if (w != null) {
        val isUnlimited = unlimited ?: (w.limit == null)
        return UserQuota(
            plan = plan,
            unlimited = isUnlimited,
            period = UsagePeriod.fromString(w.period),
            usedWords = w.used,
            limitWords = if (isUnlimited) null else w.limit,
            remainingWords = if (isUnlimited) null else (w.remaining ?: w.limit?.let { (it - w.used).coerceAtLeast(0) }),
            maxChars = w.maxChars,
            resetAt = w.resetAt ?: resetAt.orEmpty(),
            isExceeded = w.isExceeded,
            allowance = allowance?.toWordAllowance(),
            extras = w.extras?.let { e ->
                val limit = e.limit?.takeIf { it > 0 } ?: return@let null
                val remaining = e.remaining ?: (limit - e.used).coerceAtLeast(0)
                WordExtras(used = e.used, limit = limit, remaining = remaining, isExceeded = e.isExceeded || remaining <= 0)
            }
        )
    }

    // Old server: one daily limit, no character cap.
    val limit = limits?.dailyTokens ?: 0
    val used = used?.totalTokens ?: 0
    val isUnlimited = unlimited ?: (plan == Plan.PREMIUM || limit >= LEGACY_UNLIMITED)
    return UserQuota(
        plan = plan,
        unlimited = isUnlimited,
        period = UsagePeriod.DAY,
        usedWords = used,
        limitWords = if (isUnlimited || limit <= 0) null else limit,
        remainingWords = if (isUnlimited || limit <= 0) null else (remaining?.dailyTokens ?: (limit - used).coerceAtLeast(0)),
        maxChars = null,
        resetAt = resetAt.orEmpty(),
        isExceeded = isExceeded,
        allowance = allowance?.toWordAllowance()
    )
}

/** A meter the app can draw, or null when a field it reads is missing (like the web's validAllowance). */
fun AllowanceDto.toWordAllowance(): WordAllowance? {
    val percent = usedPercent?.takeIf { it.isFinite() } ?: return null
    val en = left?.englishWords?.takeIf { it.isFinite() } ?: return null
    val bo = left?.tibetanSyllables?.takeIf { it.isFinite() } ?: return null
    return WordAllowance(
        shared = shared == true,
        usedPercent = percent.coerceIn(0.0, 100.0),
        englishWordsLeft = en.toInt().coerceAtLeast(0),
        tibetanSyllablesLeft = bo.toInt().coerceAtLeast(0)
    )
}
