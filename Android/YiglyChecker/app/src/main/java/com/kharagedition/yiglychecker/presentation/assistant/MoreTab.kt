package com.kharagedition.yiglychecker.presentation.assistant

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.HelpOutline
import androidx.compose.material.icons.filled.Spa
import androidx.compose.material.icons.filled.Summarize
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistAction
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.HonorificDirection
import com.kharagedition.yiglychecker.assistant.MoreState
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.assistantErrorText
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackThumbs
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import kotlinx.coroutines.delay

@StringRes
internal fun AssistAction.labelRes(): Int = when (this) {
    AssistAction.SUMMARY -> R.string.a_action_summary
    AssistAction.CONTINUE -> R.string.a_action_continue
    AssistAction.EXPLAIN -> R.string.a_action_explain
    AssistAction.HONORIFIC -> R.string.a_action_honorific
}

private fun AssistAction.icon(): ImageVector = when (this) {
    AssistAction.SUMMARY -> Icons.Filled.Summarize
    AssistAction.CONTINUE -> Icons.Filled.EditNote
    AssistAction.EXPLAIN -> Icons.Filled.HelpOutline
    AssistAction.HONORIFIC -> Icons.Filled.Spa
}

/**
 * The More tab (A2, ASSISTANT.md "More tab"): tiles for Summary, Continue writing, Explain and
 * Honorific (ཞེ་ས, only when the server offers it). A tile runs when tapped, on the text being worked
 * on. Summary and Honorific: Use replaces; Continue: up to three cards, Use adds the chosen one after
 * the text; Explain: Copy only.
 */
@Composable
fun MoreTab(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onDone: () -> Unit
) {
    val more by controller.more.collectAsState()
    val session by controller.session.state.collectAsState()
    val myAi by controller.myAi.collectAsState()
    val extrasLock = remember(more) { controller.extrasLock() }
    val compact = LocalAssistantCompact.current
    val context = LocalContext.current
    // Explain answers in the app's language (English or Tibetan).
    val uiLanguage = if (LocalConfiguration.current.locales[0].language == "bo") "bo" else "en"
    var copied by remember { mutableStateOf(false) }
    LaunchedEffect(copied) {
        if (copied) {
            delay(1_500)
            copied = false
        }
    }

    Column {
        ActionTiles(
            actions = more.actions,
            selected = more.action,
            locked = extrasLock != null,
            onSelect = { controller.selectAssist(it, uiLanguage) }
        )
        if (more.action == AssistAction.HONORIFIC) {
            Spacer(Modifier.height(8.dp))
            DirectionChips(more.direction) { controller.setHonorificDirection(it, uiLanguage) }
        }
        Spacer(Modifier.height(if (compact) 6.dp else 8.dp))
        MyAiRow(
            title = stringResource(R.string.a_my_assistants),
            premium = controller.isPaidUser(),
            loaded = myAi.loaded,
            chips = myAi.assistants.mapNotNull { a -> a.id?.let { MyAiChip(it, a.name, assistantIcon(a.icon)) } },
            selectedId = more.assistantId,
            lockedSelected = more.premiumRequired,
            enabled = extrasLock == null,
            emptyHint = stringResource(R.string.a_my_assistants_empty),
            onSelect = { id -> myAi.assistants.firstOrNull { it.id == id }?.let(controller::selectMyAssistant) },
            onLocked = controller::showMyAssistantsUpgrade,
            tag = "my_assistant"
        )
        Spacer(Modifier.height(if (compact) 6.dp else 10.dp))

        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = if (compact) 0.dp else 72.dp)
                .verticalScroll(rememberScrollState())
        ) {
            val assistantName = more.assistantId?.let { id -> myAi.assistants.firstOrNull { it.id == id }?.name }
            MoreResults(more, assistantName, session.text.isBlank(), extrasLock != null, controller, onUpgrade)
        }

        WriteFailedNote(session)
        Spacer(Modifier.height(if (compact) 6.dp else 10.dp))
        val action = more.action
        val result = more.current
        val hasResult = result != null && !more.loading
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            SecondaryButton(
                text = stringResource(if (copied) R.string.a_copied else R.string.a_copy),
                onClick = {
                    if (result != null) {
                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        clipboard.setPrimaryClip(ClipData.newPlainText("Yigly", result))
                        copied = true
                        controller.onAssistCopied()
                    }
                },
                enabled = hasResult
            )
            if (action == AssistAction.CONTINUE && hasResult && extrasLock == null) {
                SecondaryButton(
                    text = stringResource(R.string.a_reply_more),
                    onClick = controller::moreContinuations,
                    modifier = Modifier.weight(1f, fill = false)
                )
            }
            Spacer(Modifier.weight(1f))
            if (more.assistantId != null) {
                // My assistants: Use replaces the text.
                PrimaryButton(
                    text = stringResource(R.string.a_use),
                    onClick = { if (controller.useAssist(onWriteText) != null) onDone() },
                    enabled = hasResult,
                    modifier = Modifier.testTag("more_use")
                )
            } else if (action != null && action.canUse) {
                PrimaryButton(
                    text = stringResource(if (action.appends) R.string.a_more_add else R.string.a_use),
                    onClick = { if (controller.useAssist(onWriteText) != null) onDone() },
                    enabled = hasResult,
                    modifier = Modifier.testTag("more_use")
                )
            }
        }
    }
}

@Composable
private fun ActionTiles(actions: List<AssistAction>, selected: AssistAction?, locked: Boolean, onSelect: (AssistAction) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        actions.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                row.forEach { action ->
                    ActionTile(action, action == selected, enabled = !locked, onClick = { onSelect(action) }, modifier = Modifier.weight(1f))
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun ActionTile(action: AssistAction, selected: Boolean, enabled: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val on = selected && enabled
    val content = if (on) bw.paper else bw.ink2
    Row(
        modifier = modifier
            .heightIn(min = 48.dp)
            .clip(BwSmallShape)
            .background(if (on) bw.ink else bw.panel)
            .border(1.dp, if (on) bw.ink else bw.line, BwSmallShape)
            .selectable(selected = selected, enabled = enabled, role = Role.Button, onClick = onClick)
            .alpha(if (enabled) 1f else 0.4f)
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .testTag("more_${action.api}"),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(action.icon(), contentDescription = null, tint = content, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(
            text = stringResource(action.labelRes()),
            color = content,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            textAlign = TextAlign.Start,
            maxLines = 1
        )
    }
}

/** To honorific · To plain. Changing it runs Honorific again (a tap). */
@Composable
private fun DirectionChips(selected: HonorificDirection, onSelect: (HonorificDirection) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        HonorificDirection.entries.forEach { d ->
            val isSelected = d == selected
            Row(
                modifier = Modifier
                    .height(34.dp)
                    .clip(CircleShape)
                    .background(if (isSelected) bw.ink else bw.panel)
                    .border(1.dp, if (isSelected) bw.ink else bw.line, CircleShape)
                    .selectable(selected = isSelected, role = Role.RadioButton, onClick = { onSelect(d) })
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    stringResource(if (d == HonorificDirection.TO_HONORIFIC) R.string.a_honorific_to else R.string.a_honorific_plain),
                    color = if (isSelected) bw.paper else bw.ink2,
                    fontSize = 13.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1
                )
            }
        }
    }
}

@Composable
private fun MoreResults(more: MoreState, assistantName: String?, noText: Boolean, locked: Boolean, controller: AssistantController, onUpgrade: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when {
            // My assistants without Premium: nothing was sent.
            more.premiumRequired -> NoticeCard(
                icon = Icons.Filled.WorkspacePremium,
                title = stringResource(R.string.a_my_assistants_premium),
                body = "",
                actionLabel = stringResource(R.string.a_upgrade),
                onAction = onUpgrade
            )
            locked && more.planError != null -> PlanLimitNotice(more.planError, onUpgrade)
            more.notAvailable -> NoticeCard(
                icon = Icons.Filled.Translate,
                title = stringResource(
                    R.string.a_tibetan_soon_title,
                    assistantName ?: stringResource(more.action?.labelRes() ?: R.string.a_tab_more)
                ),
                body = stringResource(R.string.a_tibetan_soon_desc)
            )
            more.error != null && more.planError != null -> PlanLimitNotice(more.planError, onUpgrade)
            more.error != null -> NoticeCard(
                icon = Icons.Filled.ErrorOutline,
                title = stringResource(R.string.a_more_error),
                body = assistantErrorText(more.error),
                actionLabel = stringResource(R.string.a_retry),
                onAction = controller::retryAssist
            )
            more.loading -> SkeletonCards(if (more.action == AssistAction.CONTINUE) 3 else 1)
            noText -> SheetHint(stringResource(R.string.a_write_first_desc))
            (more.action == null && more.assistantId == null) || more.results.isEmpty() -> SheetHint(stringResource(R.string.a_more_pick))
            else -> more.results.forEachIndexed { i, text ->
                val label = stringResource(R.string.a_version_of, i + 1, more.results.size)
                ResultCard(
                    selected = i == more.index,
                    onClick = if (more.results.size > 1) ({ controller.selectAssistResult(i) }) else null,
                    modifier = Modifier.semantics { contentDescription = "$label. $text" }
                ) {
                    ResultBody(
                        text = { m -> Text(text, style = resultStyle(text), color = bw.ink, modifier = m) },
                        thumbs = { m ->
                            controller.feedback?.let { feedback ->
                                FeedbackThumbs(feedback, remember(more.origin, more.results, i) { controller.assistTarget(i) }, modifier = m)
                            }
                        }
                    )
                }
            }
        }
    }
}
