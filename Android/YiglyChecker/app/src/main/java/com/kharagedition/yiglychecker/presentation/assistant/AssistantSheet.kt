package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.ui.theme.extra
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The bottom sheet opened from the floating pill: one sheet, three tabs (Review, Rewrite, Translate).
 * Works the same inside the accessibility overlay and inside the app (the tutorial).
 *
 * @param onWriteText writes a new full text into the field being edited.
 * @param onUpgrade opens the plan screen (Premium features).
 * @param onClose called after the closing animation has finished.
 */
@Composable
fun AssistantSheet(
    controller: AssistantController,
    onWriteText: (String) -> Unit,
    onUpgrade: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val tab by controller.tab.collectAsState()
    var visible by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var dragTotal by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(Unit) { visible = true }

    fun close() {
        if (!visible) return
        scope.launch {
            visible = false
            delay(260)
            onClose()
        }
    }

    val scrimAlpha by animateFloatAsState(
        targetValue = if (visible) 0.4f else 0f,
        animationSpec = tween(250),
        label = "scrim"
    )

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = scrimAlpha))
            .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { close() }
    ) {
        val maxSheetHeight = maxHeight * 0.86f

        AnimatedVisibility(
            visible = visible,
            modifier = Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(spring(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow)) { it },
            exit = slideOutVertically(tween(220)) { it }
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 360.dp, max = maxSheetHeight)
                    .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { }
                    .pointerInput(Unit) {
                        detectVerticalDragGestures(
                            onDragStart = { dragTotal = 0f },
                            onDragEnd = { if (dragTotal > 140f) close() },
                            onVerticalDrag = { _, amount -> dragTotal += amount }
                        )
                    }
                    .animateContentSize(spring(dampingRatio = 0.9f, stiffness = Spring.StiffnessMedium)),
                shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                color = MaterialTheme.extra.sheet,
                contentColor = MaterialTheme.colorScheme.onSurface,
                shadowElevation = 16.dp
            ) {
                Column(
                    modifier = Modifier
                        .navigationBarsPadding()
                        .padding(start = 20.dp, end = 20.dp, top = 10.dp, bottom = 16.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterHorizontally)
                            .size(width = 40.dp, height = 4.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(MaterialTheme.colorScheme.outline)
                    )
                    Header(tab = tab, onTab = controller::openTab, onClose = ::close)

                    AnimatedContent(
                        targetState = tab,
                        transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                        label = "tabContent",
                        modifier = Modifier.weight(1f, fill = false)
                    ) { current ->
                        when (current) {
                            AssistantTab.REVIEW -> ReviewTab(controller, onWriteText, onUpgrade, onDone = ::close)
                            AssistantTab.REWRITE -> RewriteTab(controller, onWriteText, onUpgrade, onDone = ::close)
                            AssistantTab.TRANSLATE -> TranslateTab(controller, onWriteText, onUpgrade, onDone = ::close)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Header(tab: AssistantTab, onTab: (AssistantTab) -> Unit, onClose: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 12.dp, bottom = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        YiglyMark(size = 32.dp)

        Row(
            modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .padding(3.dp)
        ) {
            TabButton(R.string.a_tab_review, tab == AssistantTab.REVIEW, Modifier.weight(1f)) { onTab(AssistantTab.REVIEW) }
            TabButton(R.string.a_tab_rewrite, tab == AssistantTab.REWRITE, Modifier.weight(1f)) { onTab(AssistantTab.REWRITE) }
            TabButton(R.string.a_tab_translate, tab == AssistantTab.TRANSLATE, Modifier.weight(1f)) { onTab(AssistantTab.TRANSLATE) }
        }

        IconButton(onClick = onClose, modifier = Modifier.size(40.dp)) {
            Icon(
                Icons.Filled.Close,
                contentDescription = stringResource(R.string.a_close),
                tint = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun TabButton(label: Int, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(9.dp)
    Box(
        modifier = modifier
            .then(if (selected) Modifier.shadow(1.dp, shape) else Modifier)
            .clip(shape)
            .background(if (selected) MaterialTheme.extra.sheet else Color.Transparent)
            .clickable(onClick = onClick)
            .semantics {
                role = Role.Tab
                this.selected = selected
            }
            .padding(vertical = 9.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = stringResource(label),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
