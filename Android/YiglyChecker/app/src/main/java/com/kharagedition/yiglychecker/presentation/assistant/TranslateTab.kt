package com.kharagedition.yiglychecker.presentation.assistant

import com.kharagedition.yiglychecker.ui.theme.extra
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.sp
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.TranslateState
import com.kharagedition.yiglychecker.ui.theme.tibetanAware
import kotlinx.coroutines.delay

/** Tab 3: translate the whole text, Tibetan to English by default. */
@Composable
fun TranslateTab(
    controller: AssistantController,
    onWriteText: (String) -> Unit,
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

    Column {
        LanguagePair(
            translate,
            onSwap = controller::swapLanguages,
            onPickSource = { picking = PickerFor.SOURCE },
            onPickTarget = { picking = PickerFor.TARGET }
        )
        Spacer(Modifier.height(16.dp))

        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = 96.dp)
                .verticalScroll(rememberScrollState())
        ) {
            Column {
                // Original, quiet; then the translation in a tinted box.
                Text(
                    text = session.text,
                    style = tibetanAware(session.text, MaterialTheme.typography.bodyLarge),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 4,
                    modifier = Modifier.padding(bottom = 12.dp)
                )
                ResultBox(translate, onRetry = controller::retryTranslation, onUpgrade = onUpgrade)
            }
        }

        Spacer(Modifier.height(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(
                onClick = {
                    translate.result?.let {
                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        clipboard.setPrimaryClip(ClipData.newPlainText("Yigly", it))
                        copied = true
                    }
                },
                enabled = translate.result != null,
                modifier = Modifier.height(50.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text(
                    text = stringResource(if (copied) R.string.a_copied else R.string.a_copy),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            Button(
                onClick = { controller.useTranslation()?.let(onWriteText); onDone() },
                enabled = translate.result != null,
                modifier = Modifier
                    .weight(1f)
                    .height(50.dp),
                shape = RoundedCornerShape(14.dp)
            ) { Text(stringResource(R.string.a_replace_text), style = MaterialTheme.typography.labelLarge) }
        }
    }
}

private enum class PickerFor { SOURCE, TARGET }

@Composable
private fun LanguagePair(translate: TranslateState, onSwap: () -> Unit, onPickSource: () -> Unit, onPickTarget: () -> Unit) {
    // The swap arrow turns half a turn each time it is used.
    var turns by remember { mutableStateOf(0) }
    val rotation by animateFloatAsState(turns * 180f, tween(300), label = "swapTurn")

    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        LanguageChip(translate.source?.name.orEmpty(), Modifier.weight(1f), onPickSource)
        IconButton(
            onClick = { turns++; onSwap() },
            modifier = Modifier
                .size(46.dp)
                .background(MaterialTheme.colorScheme.primaryContainer, CircleShape)
        ) {
            Icon(
                Icons.Filled.SwapHoriz,
                contentDescription = stringResource(R.string.a_swap_languages),
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.graphicsLayer { rotationZ = rotation }
            )
        }
        LanguageChip(translate.target?.name.orEmpty(), Modifier.weight(1f), onPickTarget)
    }
}

@Composable
private fun LanguageChip(name: String, modifier: Modifier, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = modifier.height(46.dp),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.extra.sheet,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
    ) {
        Row(
            modifier = Modifier.padding(start = 12.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            Text(
                name,
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
            )
            Icon(Icons.Filled.ArrowDropDown, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ResultBox(translate: TranslateState, onRetry: () -> Unit, onUpgrade: () -> Unit) {
    AnimatedContent(
        targetState = Triple(translate.loading, translate.error, translate.result),
        transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(100)) },
        label = "translateResult"
    ) { (loading, error, result) ->
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(16.dp))
                .padding(16.dp)
        ) {
            when {
                loading || (error == null && result == null) -> LoadingBars()
                error != null && translate.planError != null -> PlanLimitNotice(translate.planError, onUpgrade)
                error != null -> Column {
                    Text(
                        text = stringResource(R.string.a_translate_error),
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.error
                    )
                    Text(
                        text = error,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                    TextButton(onClick = onRetry) { Text(stringResource(R.string.a_retry)) }
                }
                else -> Text(
                    text = result.orEmpty(),
                    style = tibetanAware(result.orEmpty(), MaterialTheme.typography.bodyLarge.copy(fontSize = 18.sp)),
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }
    }
}
