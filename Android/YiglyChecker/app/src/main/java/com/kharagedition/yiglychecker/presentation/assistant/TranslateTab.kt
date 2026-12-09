package com.kharagedition.yiglychecker.presentation.assistant

import android.content.ClipData
import com.kharagedition.yiglychecker.assistant.assistantErrorText
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.TranslateState
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackThumbs
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor
import kotlinx.coroutines.delay

/** Tab 4: translate the whole text: from → to row, the result card, Copy and Use. */
@Composable
fun TranslateTab(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onDone: () -> Unit
) {
    val translate by controller.translate.collectAsState()
    val session by controller.session.state.collectAsState()
    val context = LocalContext.current
    var copied by remember { mutableStateOf(false) }
    LaunchedEffect(copied) {
        if (copied) {
            delay(1_500)
            copied = false
        }
    }

    var picking by remember { mutableStateOf<PickerFor?>(null) }
    val pickingNow = picking
    if (pickingNow != null) {
        LanguagePicker(
            title = stringResource(if (pickingNow == PickerFor.SOURCE) R.string.a_translate_from else R.string.a_translate_to),
            selected = if (pickingNow == PickerFor.SOURCE) translate.source else translate.target,
            onSelect = {
                if (pickingNow == PickerFor.SOURCE) controller.selectSource(it) else controller.selectTarget(it)
                picking = null
            },
            onBack = { picking = null }
        )
        return
    }

    val compact = LocalAssistantCompact.current
    val copyButton: @Composable () -> Unit = {
        SecondaryButton(
            text = stringResource(if (copied) R.string.a_copied else R.string.a_copy),
            onClick = {
                translate.result?.let {
                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("Yigly", it))
                    copied = true
                    controller.onTranslationCopied()
                }
            },
            enabled = translate.result != null
        )
    }
    val useButton: @Composable () -> Unit = {
        PrimaryButton(
            text = stringResource(R.string.a_use),
            onClick = { if (controller.useTranslation(onWriteText) != null) onDone() },
            enabled = translate.result != null && !translate.loading
        )
    }
    val pair: @Composable () -> Unit = {
        LanguagePair(
            translate,
            onSwap = controller::swapLanguages,
            onPickSource = { picking = PickerFor.SOURCE },
            onPickTarget = { picking = PickerFor.TARGET }
        )
    }
    Column {
        if (compact) {
            // Landscape: Copy, the languages and Use in one row, so the translation gets the rest.
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                copyButton()
                Box(Modifier.weight(1f)) { pair() }
                useButton()
            }
        } else {
            pair()
        }
        Spacer(Modifier.height(if (compact) 6.dp else 12.dp))

        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = if (compact) 0.dp else 72.dp)
                .verticalScroll(rememberScrollState())
        ) {
            Column {
                // The original, quiet (not in landscape, where the field above shows it); then the
                // translation in a card.
                if (!compact) Text(
                    text = session.text,
                    style = textStyleFor(session.text, SheetBodyStyle),
                    color = bw.ink3,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(bottom = 10.dp)
                )
                ResultBox(translate, controller, onRetry = controller::retryTranslation, onUpgrade = onUpgrade)
            }
        }

        WriteFailedNote(session)
        if (!compact) {
            Spacer(Modifier.height(10.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                copyButton()
                Spacer(Modifier.weight(1f))
                useButton()
            }
        }
    }
}

private enum class PickerFor { SOURCE, TARGET }

@Composable
private fun LanguagePair(translate: TranslateState, onSwap: () -> Unit, onPickSource: () -> Unit, onPickTarget: () -> Unit) {
    // The swap arrow turns half a turn each time it is used.
    var turns by remember { mutableIntStateOf(0) }
    val rotation by animateFloatAsState(turns * 180f, tween(300), label = "swapTurn")

    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        LanguageChip(translate.source?.label().orEmpty(), Modifier.weight(1f), onPickSource)
        IconButton(
            onClick = { turns++; onSwap() },
            modifier = Modifier
                .size(44.dp)
                .clip(CircleShape)
                .background(bw.panel)
                .border(1.dp, bw.line, CircleShape)
        ) {
            Icon(
                Icons.Filled.SwapHoriz,
                contentDescription = stringResource(R.string.a_swap_languages),
                tint = bw.ink,
                modifier = Modifier.graphicsLayer { rotationZ = rotation }
            )
        }
        LanguageChip(translate.target?.label().orEmpty(), Modifier.weight(1f), onPickTarget)
    }
}

@Composable
private fun LanguageChip(name: String, modifier: Modifier, onClick: () -> Unit) {
    Row(
        modifier = modifier
            .height(44.dp)
            .clip(BwSmallShape)
            .background(bw.panel)
            .border(1.dp, bw.line, BwSmallShape)
            .clickable(role = Role.DropdownList, onClick = onClick)
            .padding(start = 12.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        Text(
            name,
            style = SheetBodyStyle.copy(fontWeight = FontWeight.SemiBold),
            color = bw.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false)
        )
        Icon(Icons.Filled.ArrowDropDown, null, tint = bw.ink2)
    }
}

@Composable
private fun ResultBox(translate: TranslateState, controller: AssistantController, onRetry: () -> Unit, onUpgrade: () -> Unit) {
    val error = translate.error
    val result = translate.result
    when {
        error != null && translate.planError != null -> PlanLimitNotice(translate.planError, onUpgrade)
        error != null -> NoticeCard(
            icon = Icons.Filled.ErrorOutline,
            title = stringResource(R.string.a_translate_error),
            body = assistantErrorText(error),
            actionLabel = stringResource(R.string.a_retry),
            onAction = onRetry
        )
        translate.loading || result == null -> SkeletonCards(1)
        else -> ResultCard(selected = true) {
            ResultBody(
                text = { m -> Text(text = result, style = resultStyle(result, 17.sp), color = bw.ink, modifier = m) },
                thumbs = { m ->
                    controller.feedback?.let { feedback ->
                        FeedbackThumbs(feedback, remember(translate.origin, result) { controller.translateTarget() }, modifier = m)
                    }
                }
            )
        }
    }
}
