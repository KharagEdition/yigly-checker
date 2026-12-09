package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.domain.model.UserQuota
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * Reads the plan (`GET /v1/user/quota`) once each time the keyboard's ✨ panel or the floating
 * assistant opens, as the iOS keyboard does, so they do not run on the app's stale cache.
 * [fetch] returns null on failure (the cached plan is kept); [save] stores a fresh one.
 */
class QuotaRefresh(
    private val scope: CoroutineScope,
    private val fetch: suspend () -> UserQuota?,
    private val save: (UserQuota) -> Unit
) {
    private var job: Job? = null

    /** Starts one read unless one is already running. */
    fun refresh() {
        if (job?.isActive == true) return
        job = scope.launch { fetch()?.let(save) }
    }
}
