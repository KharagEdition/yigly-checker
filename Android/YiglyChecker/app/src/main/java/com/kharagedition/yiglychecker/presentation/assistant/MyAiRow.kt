package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.ui.theme.bw

/** One chip of a "My tones" / "My assistants" row. */
internal data class MyAiChip(val id: String, val label: String, val icon: ImageVector? = null)

/**
 * "My tones" under Rewrite's styles, "My assistants" under More's tiles (A4, A5, Premium).
 * Not Premium: one crowned chip that shows the Upgrade notice (nothing is sent).
 * Premium with nothing saved yet: a hint pointing to Profile.
 */
@Composable
internal fun MyAiRow(
    title: String,
    premium: Boolean,
    loaded: Boolean,
    chips: List<MyAiChip>,
    selectedId: String?,
    lockedSelected: Boolean,
    enabled: Boolean,
    emptyHint: String,
    onSelect: (String) -> Unit,
    onLocked: () -> Unit,
    tag: String
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = bw.ink3, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            if (!premium) {
                Spacer(Modifier.width(4.dp))
                Icon(Icons.Filled.WorkspacePremium, contentDescription = null, tint = bw.ink3, modifier = Modifier.size(13.dp))
            }
        }
        when {
            !premium -> Chip(
                label = title,
                icon = Icons.Filled.WorkspacePremium,
                selected = lockedSelected,
                enabled = true,
                onClick = onLocked,
                modifier = Modifier.testTag("${tag}_locked")
            )
            // Still loading (or the load failed): nothing to show yet.
            !loaded -> Unit
            chips.isEmpty() -> SheetHint(emptyHint)
            else -> LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(chips, key = { it.id }) { chip ->
                    Chip(
                        label = chip.label,
                        icon = chip.icon,
                        selected = chip.id == selectedId,
                        enabled = enabled,
                        onClick = { onSelect(chip.id) },
                        modifier = Modifier.testTag("${tag}_${chip.id}")
                    )
                }
            }
        }
    }
}

@Composable
private fun Chip(label: String, icon: ImageVector?, selected: Boolean, enabled: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val on = selected && enabled
    val content = if (on) bw.paper else bw.ink2
    Row(
        modifier = modifier
            .height(34.dp)
            .clip(CircleShape)
            .background(if (on) bw.ink else bw.panel)
            .border(1.dp, if (on) bw.ink else bw.line, CircleShape)
            .selectable(selected = selected, enabled = enabled, role = Role.Button, onClick = onClick)
            .alpha(if (enabled) 1f else 0.4f)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = content, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(
            text = label,
            color = content,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1
        )
    }
}
