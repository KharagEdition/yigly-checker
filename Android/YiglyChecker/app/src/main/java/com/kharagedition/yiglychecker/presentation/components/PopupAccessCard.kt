package com.kharagedition.yiglychecker.presentation.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R

/**
 * What a tap on the "Yigly pop-up (Accessibility)" entry does. Turning the pop-up on is giving
 * Yigly the Accessibility permission, so Play's disclosure ([AccessibilityConsentDialog]) comes
 * first; turning it off needs no consent. Plain Kotlin so the rule is unit-tested.
 */
enum class PopupAccessTap {
    /** Show the disclosure; the settings open when the user agrees. */
    ASK_CONSENT,
    /** Open the settings straight away. */
    OPEN_SETTINGS;

    companion object {
        fun whenPopupIs(on: Boolean): PopupAccessTap = if (on) OPEN_SETTINGS else ASK_CONSENT
    }
}

object PopupAccessTags {
    const val CARD = "popup_access_card"
    const val NOTE = "popup_access_note"
    const val STEPS = "popup_access_steps"
}

/**
 * Home's quick card for the Yigly pop-up: whether its Accessibility service is on, one tap to the
 * phone's setting for it, and what to do when a payment app refuses to pay while it is on. Looks
 * like the keyboard card above it (white card, blue when on).
 */
@Composable
fun PopupAccessCard(enabled: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val accent = if (enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    val tile = if (enabled) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .testTag(PopupAccessTags.CARD)
                .clickable(onClick = onClick)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(tile), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Layers, contentDescription = null, tint = accent)
            }
            Column(Modifier.weight(1f)) {
                Text(
                    stringResource(if (enabled) R.string.s_popup_card_on else R.string.s_popup_card_off),
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    stringResource(if (enabled) R.string.s_popup_card_on_desc else R.string.s_popup_card_off_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(MaterialTheme.colorScheme.outline.copy(alpha = 0.4f)))
        PaymentWarningNote(Modifier.padding(horizontal = 16.dp))
    }
}

/**
 * "A payment app shows a safety warning?": closed, one line; open, why and the three steps. Under
 * the pop-up card on Home and under the Accessibility row in Settings.
 */
@Composable
fun PaymentWarningNote(modifier: Modifier = Modifier) {
    var open by rememberSaveable { mutableStateOf(false) }
    Column(modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .testTag(PopupAccessTags.NOTE)
                .clickable { open = !open }
                .padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(
                stringResource(R.string.s_popup_pay_title),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.weight(1f)
            )
            Icon(
                if (open) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp)
            )
        }
        if (open) {
            Column(
                modifier = Modifier.testTag(PopupAccessTags.STEPS).padding(bottom = 14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    stringResource(R.string.s_popup_pay_note),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                // Each step's text starts with its number.
                for (step in listOf(R.string.s_popup_pay_step1, R.string.s_popup_pay_step2, R.string.s_popup_pay_step3)) {
                    Text(
                        stringResource(step),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                }
            }
        }
    }
}
