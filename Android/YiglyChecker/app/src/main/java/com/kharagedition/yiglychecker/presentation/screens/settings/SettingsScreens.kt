package com.kharagedition.yiglychecker.presentation.screens.settings

import android.content.pm.PackageManager
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.graphics.drawable.toBitmap
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.local.DefaultBlocklist
import com.kharagedition.yiglychecker.assistant.PillContent
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.domain.model.IssueType
import com.kharagedition.yiglychecker.presentation.assistant.AssistantPill
import com.kharagedition.yiglychecker.presentation.components.AccessibilityConsentDialog
import com.kharagedition.yiglychecker.presentation.components.RowDivider
import com.kharagedition.yiglychecker.presentation.components.SectionLabel
import com.kharagedition.yiglychecker.presentation.components.SettingLinkRow
import com.kharagedition.yiglychecker.presentation.components.SettingSwitchRow
import com.kharagedition.yiglychecker.presentation.components.YiglyTopBar
import com.kharagedition.yiglychecker.presentation.components.PaymentWarningNote
import com.kharagedition.yiglychecker.presentation.components.PopupAccessTap
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.utils.isAccessibilityServiceEnabled
import com.kharagedition.yiglychecker.utils.openYiglyAccessibilitySettings

// ── Settings ────────────────────────────────────────────────────────────

@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onAppearance: () -> Unit,
    onBlockedApps: () -> Unit,
    viewModel: AssistantSettingsViewModel = hiltViewModel()
) {
    val settings by viewModel.settings.collectAsState()
    val context = LocalContext.current
    // The user's blocks plus the default-blocked apps installed here (the list the next screen shows).
    val blockedCount = remember(settings.blockedPackages, settings.unblockedDefaults) {
        settings.blockedPackages.size +
            (DefaultBlocklist.packages - settings.unblockedDefaults - settings.blockedPackages).count { context.isInstalled(it) }
    }
    var accessibilityOn by remember { mutableStateOf(isAccessibilityServiceEnabled(context)) }
    var showConsent by remember { mutableStateOf(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { accessibilityOn = isAccessibilityServiceEnabled(context) }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize()) {
            YiglyTopBar(title = stringResource(R.string.s_settings), onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .navigationBarsPadding()
            ) {
                SectionLabel(stringResource(R.string.s_settings_assistant), Modifier.padding(top = 4.dp))
                SettingSwitchRow(
                    title = stringResource(R.string.s_floating),
                    description = stringResource(R.string.s_floating_desc),
                    checked = settings.assistantEnabled,
                    onCheckedChange = viewModel::setAssistantEnabled
                )
                RowDivider()
                SettingSwitchRow(
                    title = stringResource(R.string.s_check_typing),
                    description = stringResource(R.string.s_check_typing_desc),
                    // What the editor does now (on until chosen); the switch sets the assistant too.
                    checked = settings.editorCheckWhileTyping,
                    onCheckedChange = viewModel::setCheckWhileTyping
                )
                RowDivider()
                // The same entry as Home's pop-up card: on or off, one tap to the phone's setting.
                SettingLinkRow(
                    title = stringResource(R.string.s_popup_setting),
                    value = stringResource(if (accessibilityOn) R.string.s_acc_on else R.string.s_acc_off),
                    onClick = {
                        when (PopupAccessTap.whenPopupIs(accessibilityOn)) {
                            PopupAccessTap.ASK_CONSENT -> showConsent = true
                            PopupAccessTap.OPEN_SETTINGS -> openYiglyAccessibilitySettings(context)
                        }
                    }
                )
                PaymentWarningNote()

                SectionLabel(stringResource(R.string.s_floating_button))
                SettingLinkRow(stringResource(R.string.s_appearance), onAppearance)
                RowDivider()
                SettingLinkRow(
                    title = stringResource(R.string.s_blocked_apps),
                    value = pluralStringResource(R.plurals.s_n_apps, blockedCount, blockedCount),
                    onClick = onBlockedApps
                )
            }
        }
    }

    if (showConsent) {
        AccessibilityConsentDialog(
            onDismiss = { showConsent = false },
            onConfirm = {
                showConsent = false
                openYiglyAccessibilitySettings(context)
            }
        )
    }
}

// ── Appearance ──────────────────────────────────────────────────────────

@Composable
fun AppearanceScreen(
    onBack: () -> Unit,
    viewModel: AssistantSettingsViewModel = hiltViewModel()
) {
    val settings by viewModel.settings.collectAsState()
    // Which look is being previewed: the pill with suggestions, or the quiet waiting pill.
    var showActive by remember { mutableStateOf(true) }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize()) {
            YiglyTopBar(
                title = stringResource(R.string.s_appearance),
                onBack = onBack,
                actions = {
                    TextButton(onClick = viewModel::resetAppearance) { Text(stringResource(R.string.s_reset)) }
                }
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .navigationBarsPadding()
            ) {
                Text(
                    stringResource(R.string.s_appearance_desc),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 16.dp)
                )

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .padding(4.dp)
                ) {
                    ModeTab(stringResource(R.string.s_tab_active), showActive, Modifier.weight(1f)) { showActive = true }
                    ModeTab(stringResource(R.string.s_tab_waiting), !showActive, Modifier.weight(1f)) { showActive = false }
                }

                // Live preview on a mock screen edge.
                Box(
                    modifier = Modifier
                        .padding(top = 16.dp)
                        .fillMaxWidth()
                        .heightIn(min = 110.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(MaterialTheme.extra.card)
                        .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp)),
                    contentAlignment = Alignment.CenterEnd
                ) {
                    Text(
                        stringResource(R.string.s_preview),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.align(Alignment.TopStart).padding(14.dp)
                    )
                    AssistantPill(
                        content = if (showActive) PillContent.Found(3, IssueType.SPELLING, "don't") else PillContent.Idle,
                        settings = settings,
                        flatSideIsRight = true,
                        hasText = showActive
                    )
                }

                SectionLabel(stringResource(R.string.s_size))
                LevelSlider(settings.pillSize, viewModel::setSize)
                SectionLabel(stringResource(R.string.s_transparency))
                LevelSlider(settings.pillTransparency, viewModel::setTransparency)

                Column(Modifier.padding(top = 12.dp)) {
                    SettingSwitchRow(
                        title = stringResource(R.string.s_compact),
                        description = stringResource(R.string.s_compact_desc),
                        checked = settings.compactPill,
                        onCheckedChange = viewModel::setCompact
                    )
                    RowDivider()
                    SettingSwitchRow(
                        title = stringResource(R.string.s_undo_button),
                        description = stringResource(R.string.s_undo_desc),
                        checked = settings.showUndo,
                        onCheckedChange = viewModel::setShowUndo
                    )
                }
            }
        }
    }
}

@Composable
private fun ModeTab(label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(9.dp))
            .background(if (selected) MaterialTheme.colorScheme.surface else androidx.compose.ui.graphics.Color.Transparent)
            .clickable(onClick = onClick)
            .padding(vertical = 10.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun LevelSlider(level: Int, onChange: (Int) -> Unit) {
    Slider(
        value = level.toFloat(),
        onValueChange = { onChange(it.toInt().coerceIn(OverlaySettings.MIN_LEVEL, OverlaySettings.MAX_LEVEL)) },
        valueRange = OverlaySettings.MIN_LEVEL.toFloat()..OverlaySettings.MAX_LEVEL.toFloat(),
        steps = OverlaySettings.MAX_LEVEL - OverlaySettings.MIN_LEVEL - 1,
        colors = SliderDefaults.colors(
            thumbColor = MaterialTheme.colorScheme.primary,
            activeTrackColor = MaterialTheme.colorScheme.primary,
            inactiveTrackColor = MaterialTheme.colorScheme.outline
        )
    )
}

// ── Blocked apps ────────────────────────────────────────────────────────

@Composable
fun BlockedAppsScreen(
    onBack: () -> Unit,
    viewModel: AssistantSettingsViewModel = hiltViewModel()
) {
    val settings by viewModel.settings.collectAsState()
    val context = LocalContext.current
    val blocked = remember(settings.blockedPackages) {
        settings.blockedPackages.map { pkg -> BlockedApp(pkg, context.appLabel(pkg), context.appIcon(pkg)) }
            .sortedBy { it.label.lowercase() }
    }
    // Only the default-blocked apps installed here (and visible to us); the rest are blocked all the same.
    val blockedByDefault = remember(settings.blockedPackages, settings.unblockedDefaults) {
        (DefaultBlocklist.packages - settings.unblockedDefaults - settings.blockedPackages)
            .filter { context.isInstalled(it) }
            .map { pkg -> BlockedApp(pkg, context.appLabel(pkg), context.appIcon(pkg)) }
            .sortedBy { it.label.lowercase() }
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize()) {
            YiglyTopBar(title = stringResource(R.string.s_blocked_apps), onBack = onBack)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .navigationBarsPadding()
            ) {
                Text(
                    stringResource(R.string.s_blocked_desc),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Column(
                    modifier = Modifier
                        .padding(top = 16.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.primaryContainer)
                        .padding(16.dp)
                ) {
                    Text(stringResource(R.string.s_block_here), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onBackground)
                    Text(
                        stringResource(R.string.s_block_here_desc),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }

                SectionLabel(stringResource(R.string.s_blocked_by_you))
                if (blocked.isEmpty()) {
                    Text(
                        stringResource(R.string.s_none_blocked),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 12.dp)
                    )
                }
                BlockedAppRows(blocked, onUnblock = viewModel::unblock)

                if (blockedByDefault.isNotEmpty()) {
                    SectionLabel(stringResource(R.string.s_blocked_by_default))
                    Text(
                        stringResource(R.string.s_blocked_by_default_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(bottom = 4.dp)
                    )
                    BlockedAppRows(blockedByDefault, onUnblock = viewModel::unblock)
                }

                SectionLabel(stringResource(R.string.s_always_off))
                Column(Modifier.padding(vertical = 8.dp)) {
                    Text(stringResource(R.string.s_password_fields), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground)
                    Text(
                        stringResource(R.string.s_password_fields_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 2.dp)
                    )
                }
            }
        }
    }
}

private class BlockedApp(val packageName: String, val label: String, val icon: android.graphics.Bitmap?)

@Composable
private fun BlockedAppRows(apps: List<BlockedApp>, onUnblock: (String) -> Unit) {
    apps.forEachIndexed { index, app ->
        if (index > 0) RowDivider()
        Row(
            modifier = Modifier.fillMaxWidth().heightIn(min = 60.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            val icon = app.icon
            if (icon != null) {
                Image(bitmap = icon.asImageBitmap(), contentDescription = null, modifier = Modifier.size(36.dp).clip(RoundedCornerShape(8.dp)))
            } else {
                Box(Modifier.size(36.dp).clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.surfaceVariant))
            }
            Text(
                app.label,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f)
            )
            TextButton(onClick = { onUnblock(app.packageName) }) {
                Text(stringResource(R.string.s_unblock))
            }
        }
    }
}

private fun android.content.Context.isInstalled(packageName: String): Boolean = try {
    packageManager.getApplicationInfo(packageName, 0)
    true
} catch (_: PackageManager.NameNotFoundException) {
    false
}

/** The app's name, or the package name when the app is gone or hidden from us. */
private fun android.content.Context.appLabel(packageName: String): String = try {
    packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
} catch (_: PackageManager.NameNotFoundException) {
    packageName
}

private fun android.content.Context.appIcon(packageName: String): android.graphics.Bitmap? = try {
    packageManager.getApplicationIcon(packageName).toBitmap(96, 96)
} catch (_: Exception) {
    null
}
