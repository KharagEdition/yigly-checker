package com.kharagedition.yiglychecker.presentation.screens.keyboard

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AddCircleOutline
import androidx.compose.material.icons.filled.DragHandle
import androidx.compose.material.icons.filled.RemoveCircleOutline
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.ime.icon
import com.kharagedition.yiglychecker.keyboard.ime.labelRes
import com.kharagedition.yiglychecker.presentation.components.BetaBadge
import com.kharagedition.yiglychecker.presentation.components.betaDescription
import com.kharagedition.yiglychecker.presentation.components.isBeta
import kotlin.math.roundToInt

/**
 * "AI buttons" (A3): which ✨ actions sit in the keyboard's suggestion bar (K1), and in what order;
 * the same order leads the ✨ panel's tabs. "In the bar" can be reordered with the drag handles (or
 * the screen reader's move up / move down); "More actions" are added with ⊕, at most [AiBar.MAX].
 * Saved on every change ([KeyboardSettings.aiButtons]); the keyboard reads it the next time it opens.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AiButtonsScreen(settings: KeyboardSettings, onBack: () -> Unit) {
    var chosen by remember { mutableStateOf(settings.aiButtons) }
    fun save(list: List<AiAction>) {
        chosen = list
        settings.aiButtons = list
    }
    BackHandler(onBack = onBack)

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.kb_ai_buttons_title)) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface,
                    navigationIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant
                )
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text(stringResource(R.string.kb_ai_buttons_desc), style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            item { Label(stringResource(R.string.kb_ai_buttons_in_bar)) }
            item {
                ChooserCard {
                    if (chosen.isEmpty()) {
                        Text(stringResource(R.string.kb_ai_buttons_none), style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(16.dp))
                    }
                    ReorderableRows(chosen, onMove = { from, to -> save(AiBar.move(chosen, from, to)) }, onRemove = { save(AiBar.remove(chosen, it)) })
                }
            }
            val others = AiBar.others(chosen)
            if (others.isNotEmpty()) {
                item { Label(stringResource(R.string.kb_ai_buttons_more)) }
                item {
                    ChooserCard {
                        val full = chosen.size >= AiBar.MAX
                        for (action in others) {
                            ActionRow(action, trailing = {
                                val add = stringResource(R.string.kb_cd_add_button, stringResource(action.labelRes()))
                                IconButton(onClick = { save(AiBar.add(chosen, action)) }, enabled = !full) {
                                    Icon(Icons.Filled.AddCircleOutline, contentDescription = add,
                                        tint = if (full) MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.primary)
                                }
                            })
                        }
                        if (full) {
                            Text(stringResource(R.string.kb_ai_buttons_limit, AiBar.MAX), style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp))
                        }
                    }
                }
            }
            item {
                Text(stringResource(R.string.kb_ai_buttons_privacy), style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

private val ROW_HEIGHT = 56.dp

/** The bar's buttons, each with a drag handle; a row dragged past half a row swaps with its neighbour. */
@Composable
private fun ReorderableRows(chosen: List<AiAction>, onMove: (Int, Int) -> Unit, onRemove: (AiAction) -> Unit) {
    val rowPx = with(LocalDensity.current) { ROW_HEIGHT.toPx() }
    var dragging by remember { mutableStateOf<AiAction?>(null) }
    var offset by remember { mutableFloatStateOf(0f) }
    val moveUp = stringResource(R.string.kb_cd_move_up)
    val moveDown = stringResource(R.string.kb_cd_move_down)
    val dragLabel = stringResource(R.string.kb_cd_drag)
    Column {
        chosen.forEachIndexed { index, action -> key(action) {
            // Read inside the drag, which outlives a recomposition (the row keeps its gesture as it moves).
            val list by rememberUpdatedState(chosen)
            val move by rememberUpdatedState(onMove)
            val name = stringResource(action.labelRes())
            val remove = stringResource(R.string.kb_cd_remove_button, name)
            val lifted = action == dragging
            Box(
                Modifier
                    .offset { IntOffset(0, if (lifted) offset.roundToInt() else 0) }
                    .background(if (lifted) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface)
                    .semantics {
                        customActions = buildList {
                            if (index > 0) add(CustomAccessibilityAction(moveUp) { onMove(index, index - 1); true })
                            if (index < chosen.lastIndex) add(CustomAccessibilityAction(moveDown) { onMove(index, index + 1); true })
                        }
                    }
            ) {
                ActionRow(
                    action,
                    leading = {
                        Box(
                            Modifier.size(40.dp)
                                .pointerInput(action) {
                                    detectDragGestures(
                                        onDragStart = { dragging = action; offset = 0f },
                                        onDragEnd = { dragging = null; offset = 0f },
                                        onDragCancel = { dragging = null; offset = 0f }
                                    ) { change, amount ->
                                        change.consume()
                                        offset += amount.y
                                        val current = list.indexOf(action)
                                        // Past half a row: swap, and keep the row under the finger.
                                        if (offset > rowPx / 2 && current in 0 until list.lastIndex) {
                                            move(current, current + 1); offset -= rowPx
                                        } else if (offset < -rowPx / 2 && current > 0) {
                                            move(current, current - 1); offset += rowPx
                                        }
                                    }
                                }
                                .semantics { contentDescription = dragLabel },
                            contentAlignment = Alignment.Center
                        ) { Icon(Icons.Filled.DragHandle, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                    },
                    trailing = {
                        IconButton(onClick = { onRemove(action) }) {
                            Icon(Icons.Filled.RemoveCircleOutline, contentDescription = remove, tint = MaterialTheme.colorScheme.error)
                        }
                    }
                )
            }
        } }
    }
}

@Composable
private fun ActionRow(action: AiAction, leading: (@Composable () -> Unit)? = null, trailing: @Composable () -> Unit) {
    Row(
        Modifier.fillMaxWidth().height(ROW_HEIGHT).padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        leading?.invoke()
        Icon(action.icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = if (leading == null) 8.dp else 0.dp).size(22.dp))
        val name = stringResource(action.labelRes())
        // "Translate, beta" for TalkBack; the pill itself is hidden from it.
        val spoken = if (action.isBeta) betaDescription(name) else name
        Row(
            Modifier.weight(1f).semantics(mergeDescendants = true) { contentDescription = spoken },
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(name, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f, fill = false))
            if (action.isBeta) BetaBadge(color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 6.dp))
        }
        trailing()
    }
}

@Composable
private fun Label(text: String) {
    Text(text, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun ChooserCard(content: @Composable () -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp,
        shadowElevation = 1.dp
    ) { Column { content() } }
}
