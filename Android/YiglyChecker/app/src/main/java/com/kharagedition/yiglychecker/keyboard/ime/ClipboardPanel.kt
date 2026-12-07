package com.kharagedition.yiglychecker.keyboard.ime

import androidx.compose.foundation.background
import com.kharagedition.yiglychecker.R
import androidx.compose.ui.res.stringResource
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.keyboard.core.ClipboardHistory
import com.kharagedition.yiglychecker.keyboard.core.ClipboardKeep

/**
 * The clipboard page that replaces the keys (📋 in the bar): what was copied recently (an hour by
 * default, see [ClipboardKeep]) and
 * the pinned items, newest first. Tap an item to type it; pin keeps it, × removes it. The bottom
 * row matches the emoji page: back to the letters and backspace.
 */
@Composable
fun ClipboardPanel(
    items: List<ClipboardHistory.Item>,
    enabled: Boolean,
    keep: ClipboardKeep,
    colors: KeyboardColors,
    onPaste: (String) -> Unit,
    onPin: (String, Boolean) -> Unit,
    onRemove: (String) -> Unit,
    onClear: () -> Unit,
    onBackspace: () -> Unit,
    onLetters: () -> Unit,
    lettersLabel: String
) {
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().height(36.dp).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(stringResource(R.string.kb_clipboard_title), color = colors.keyText, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            if (items.any { !it.pinned }) {
                Text(
                    stringResource(R.string.kb_clipboard_clear),
                    color = colors.yigly,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable(onClick = onClear)
                        .padding(horizontal = 8.dp, vertical = 4.dp).semantics { role = Role.Button }
                )
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (items.isEmpty()) {
                Text(
                    if (enabled) stringResource(when (keep) {
                        ClipboardKeep.HOUR -> R.string.kb_clipboard_empty
                        ClipboardKeep.DAY -> R.string.kb_clipboard_empty_day
                        ClipboardKeep.UNTIL_DELETED -> R.string.kb_clipboard_empty_forever
                    })
                    else stringResource(R.string.kb_clipboard_off),
                    color = colors.secondary,
                    fontSize = 13.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.align(Alignment.Center).padding(horizontal = 32.dp)
                )
            } else {
                LazyColumn(
                    Modifier.fillMaxSize().padding(horizontal = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(items, key = { it.text }) { item -> ClipRow(item, colors, onPaste, onPin, onRemove) }
                }
            }
        }
        val deleteLabel = stringResource(R.string.kb_cd_delete)
        Row(Modifier.fillMaxWidth().height(46.dp).padding(horizontal = 6.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(
                Modifier.weight(1.5f).fillMaxSize().clip(RoundedCornerShape(6.dp)).background(colors.functionKey).clickable(onClick = onLetters),
                contentAlignment = Alignment.Center
            ) { FittedLabel(lettersLabel, color = colors.keyText, maxSize = 15.sp, fillHeight = 0.55f) }
            Box(Modifier.weight(6f))
            Box(
                Modifier.weight(1.5f).fillMaxSize().clip(RoundedCornerShape(6.dp)).background(colors.functionKey)
                    .clickable(onClick = onBackspace).semantics { contentDescription = deleteLabel },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Filled.Backspace, contentDescription = null, tint = colors.keyText, modifier = Modifier.size(20.dp)) }
        }
    }
}

@Composable
private fun ClipRow(
    item: ClipboardHistory.Item,
    colors: KeyboardColors,
    onPaste: (String) -> Unit,
    onPin: (String, Boolean) -> Unit,
    onRemove: (String) -> Unit
) {
    val pasteLabel = stringResource(R.string.kb_cd_paste, item.text.take(60))
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(colors.characterKey)
            .clickable { onPaste(item.text) }
            .semantics { contentDescription = pasteLabel }
            .padding(start = 12.dp, top = 6.dp, bottom = 6.dp, end = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            item.text,
            color = colors.keyText,
            fontSize = 14.sp,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f)
        )
        SmallIcon(
            if (item.pinned) Icons.Filled.PushPin else Icons.Outlined.PushPin,
            if (item.pinned) stringResource(R.string.kb_cd_unpin) else stringResource(R.string.kb_cd_pin),
            if (item.pinned) colors.yigly else colors.secondary
        ) { onPin(item.text, !item.pinned) }
        SmallIcon(Icons.Filled.Close, stringResource(R.string.kb_cd_remove), colors.secondary) { onRemove(item.text) }
    }
}

@Composable
private fun SmallIcon(icon: ImageVector, description: String, tint: androidx.compose.ui.graphics.Color, onClick: () -> Unit) {
    Box(
        Modifier.size(36.dp).clip(RoundedCornerShape(18.dp)).clickable(onClick = onClick)
            .semantics { contentDescription = description; role = Role.Button },
        contentAlignment = Alignment.Center
    ) { Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp)) }
}
