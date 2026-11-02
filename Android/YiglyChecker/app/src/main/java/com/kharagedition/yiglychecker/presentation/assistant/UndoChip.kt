package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Redo
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.UndoOffer

/**
 * The small Undo / Redo chip that sits above the floating pill after Yigly changed the text.
 * Like the pill it rests against a screen edge ([flatSideIsRight]). Redo appears after an Undo.
 */
@Composable
fun UndoChip(
    offer: UndoOffer,
    flatSideIsRight: Boolean,
    onUndo: () -> Unit,
    onRedo: () -> Unit,
    modifier: Modifier = Modifier
) {
    val shape = if (flatSideIsRight) {
        RoundedCornerShape(topStart = 50.dp, bottomStart = 50.dp, topEnd = 0.dp, bottomEnd = 0.dp)
    } else {
        RoundedCornerShape(topStart = 0.dp, bottomStart = 0.dp, topEnd = 50.dp, bottomEnd = 50.dp)
    }
    val ink = MaterialTheme.colorScheme.surface
    Box(
        modifier = modifier
            // Room for the shadow on every side but the flat one.
            .padding(
                start = if (flatSideIsRight) 6.dp else 0.dp,
                end = if (flatSideIsRight) 0.dp else 6.dp,
                top = 6.dp,
                bottom = 6.dp
            )
            .shadow(4.dp, shape)
            .clip(shape)
            .background(MaterialTheme.colorScheme.onSurface)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(start = if (flatSideIsRight) 4.dp else 0.dp, end = if (flatSideIsRight) 0.dp else 4.dp)
        ) {
            if (offer.canUndo) {
                ChipAction(Icons.AutoMirrored.Filled.Undo, stringResource(R.string.a_undo), stringResource(R.string.a_pill_undo), onUndo)
            }
            if (offer.canUndo && offer.canRedo) {
                Spacer(Modifier.width(1.dp).height(18.dp).background(ink.copy(alpha = 0.3f)))
            }
            if (offer.canRedo) {
                ChipAction(Icons.AutoMirrored.Filled.Redo, stringResource(R.string.a_redo), stringResource(R.string.a_pill_redo), onRedo)
            }
        }
    }
}

@Composable
private fun ChipAction(icon: ImageVector, label: String, description: String, onClick: () -> Unit) {
    val ink = MaterialTheme.colorScheme.surface
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .heightIn(min = 36.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = description }
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Icon(icon, contentDescription = null, tint = ink, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(5.dp))
        Text(label, color = ink, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
    }
}
