package com.kharagedition.yiglychecker.presentation.assistant

import androidx.annotation.StringRes
import com.kharagedition.yiglychecker.assistant.assistantErrorText
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackThumbs
import com.kharagedition.yiglychecker.assistant.HumanizeVoice
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw

@StringRes
private fun HumanizeVoice.labelRes(): Int = when (this) {
    HumanizeVoice.NATURAL -> R.string.a_voice_natural
    HumanizeVoice.SCHOLAR -> R.string.a_voice_scholar
    HumanizeVoice.STORYTELLER -> R.string.a_voice_storyteller
    HumanizeVoice.CONCISE -> R.string.a_voice_concise
    HumanizeVoice.MY_VOICE -> R.string.a_voice_mine
}

/**
 * Tab 3 (ASSISTANT.md, "Humanize tab"): voice chips, one Humanize button, one result card, then
 * "Try again" and Use. Premium only: other plans see the chips greyed and a notice, and nothing is sent.
 *
 * @param onOpenProfile opens the Profile, where "My voice" is written; null where the host can't.
 */
@Composable
fun HumanizeTab(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onOpenProfile: (() -> Unit)?,
    onDone: () -> Unit
) {
    val state by controller.humanize.collectAsState()
    val session by controller.session.state.collectAsState()
    val premium = !state.premiumRequired && controller.isPaidUser()
    val voiceReady = controller.canUseVoice(state.voice)

    val compact = LocalAssistantCompact.current
    Column {
        val chips: @Composable () -> Unit = {
            HumanizeVoice.entries.forEach { voice ->
                VoiceChip(
                    label = stringResource(voice.labelRes()),
                    selected = voice == state.voice,
                    enabled = premium && !state.loading,
                    onClick = { controller.selectVoice(voice) }
                )
            }
        }
        if (compact) {
            // Landscape: one row that scrolls sideways.
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.alpha(if (premium) 1f else 0.4f).horizontalScroll(rememberScrollState())
            ) { chips() }
        } else {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.alpha(if (premium) 1f else 0.4f)
            ) { chips() }
        }

        if (premium && state.voice == HumanizeVoice.MY_VOICE && !voiceReady) {
            NoticeCard(
                icon = null,
                title = null,
                body = stringResource(R.string.a_voice_mine_missing),
                modifier = Modifier.padding(top = 10.dp)
            ) {
                if (onOpenProfile != null) {
                    TextButton(onClick = onOpenProfile, modifier = Modifier.padding(top = 4.dp)) {
                        Text(
                            stringResource(R.string.a_open_profile),
                            color = bw.ink,
                            fontWeight = FontWeight.SemiBold,
                            textDecoration = TextDecoration.Underline
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(if (compact) 6.dp else 12.dp))

        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = if (compact) 0.dp else 72.dp)
                .verticalScroll(rememberScrollState())
        ) {
            when {
                !premium -> NoticeCard(
                    icon = Icons.Filled.WorkspacePremium,
                    title = stringResource(R.string.a_humanize_premium_title),
                    body = "",
                    actionLabel = stringResource(R.string.a_upgrade),
                    onAction = onUpgrade
                )
                state.error != null && state.planError != null -> PlanLimitNotice(state.planError!!, onUpgrade)
                state.error != null -> NoticeCard(
                    icon = Icons.Filled.ErrorOutline,
                    title = stringResource(R.string.a_humanize_error),
                    body = assistantErrorText(state.error),
                    actionLabel = stringResource(R.string.a_retry),
                    onAction = controller::runHumanize
                )
                state.loading -> SkeletonCards(1)
                state.result != null -> ResultCard(selected = true) {
                    val result = state.result.orEmpty()
                    ResultBody(
                        text = { m -> Text(result, style = resultStyle(result), color = bw.ink, modifier = m) },
                        thumbs = { m ->
                            controller.feedback?.let { feedback ->
                                FeedbackThumbs(feedback, remember(state.origin, state.result) { controller.humanizeTarget() }, modifier = m)
                            }
                        }
                    )
                }
                else -> SheetHint(stringResource(R.string.a_humanize_hint))
            }
        }

        if (premium) {
            WriteFailedNote(session)
            Spacer(Modifier.height(if (compact) 6.dp else 10.dp))
            if (state.result == null || state.loading) {
                PrimaryButton(
                    text = stringResource(R.string.a_humanize_action),
                    onClick = controller::runHumanize,
                    enabled = !state.loading && voiceReady && session.text.isNotBlank(),
                    modifier = Modifier.fillMaxWidth()
                )
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    SecondaryButton(stringResource(R.string.a_retry), onClick = controller::runHumanize)
                    PrimaryButton(
                        text = stringResource(R.string.a_use),
                        onClick = { if (controller.useHumanized(onWriteText) != null) onDone() }
                    )
                }
            }
        }
    }
}

@Composable
private fun VoiceChip(label: String, selected: Boolean, enabled: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (selected) bw.ink else bw.panel)
            .border(1.dp, if (selected) bw.ink else bw.line, CircleShape)
            .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = onClick)
            .heightIn(min = 36.dp)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, style = SheetSmallStyle.copy(fontWeight = FontWeight.Medium), color = if (selected) bw.paper else bw.ink2)
    }
}
