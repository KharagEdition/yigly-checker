package com.kharagedition.yiglychecker.presentation.screens.home

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notes
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.compose.runtime.collectAsState
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import coil.compose.AsyncImage
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.WordAllowance
import com.kharagedition.yiglychecker.presentation.components.BetaBadge
import com.kharagedition.yiglychecker.presentation.components.UsageBar
import com.kharagedition.yiglychecker.presentation.components.betaDescription
import com.kharagedition.yiglychecker.presentation.components.isBeta
import com.kharagedition.yiglychecker.presentation.components.YiglyButton
import com.kharagedition.yiglychecker.presentation.components.planLabel
import com.kharagedition.yiglychecker.presentation.components.allowanceLeftText
import com.kharagedition.yiglychecker.presentation.components.wordExtrasText
import com.kharagedition.yiglychecker.presentation.components.wordUsageText
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.TibetanFontFamily
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.ui.theme.hasTibetan
import com.kharagedition.yiglychecker.keyboard.ime.isYiglyKeyboardEnabled
import com.kharagedition.yiglychecker.presentation.screens.keyboard.KeyboardHomeCard
import com.kharagedition.yiglychecker.presentation.components.AccessibilityConsentDialog
import com.kharagedition.yiglychecker.presentation.components.PopupAccessCard
import com.kharagedition.yiglychecker.presentation.components.PopupAccessTap
import com.kharagedition.yiglychecker.utils.isAccessibilityServiceEnabled
import com.kharagedition.yiglychecker.utils.openYiglyAccessibilitySettings

/** Which tool a quick action opens in the editor. */
enum class QuickTool(val argument: String) { CHECK("check"), TONE("tone"), TRANSLATE("translate"), HUMANIZE("humanize") }

/**
 * Home: whether the assistant is on, a place to start writing, the four tools, today's usage, and the
 * latest drafts.
 */
@Composable
fun HomeScreen(
    onProfileClick: () -> Unit,
    onUpgradeClick: () -> Unit,
    onFinishSetup: () -> Unit,
    onKeyboardClick: () -> Unit,
    onDocumentClick: (String) -> Unit,
    onNewDocumentClick: () -> Unit,
    onToolClick: (QuickTool) -> Unit,
    viewModel: HomeViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    val settings by viewModel.overlaySettings.collectAsState()
    val context = LocalContext.current

    // A failed delete used to vanish silently: the document stayed and nothing said why.
    state.error?.let { message ->
        val text = stringResource(message)
        androidx.compose.runtime.LaunchedEffect(message) {
            android.widget.Toast.makeText(context, text, android.widget.Toast.LENGTH_LONG).show()
            viewModel.clearError()
        }
    }

    var accessibilityOn by remember { mutableStateOf(isAccessibilityServiceEnabled(context)) }
    var keyboardOn by remember { mutableStateOf(isYiglyKeyboardEnabled(context)) }
    // Back from the editor (or another app): the drafts, plan and email banner may have changed.
    var firstResume by remember { mutableStateOf(true) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        accessibilityOn = isAccessibilityServiceEnabled(context)
        keyboardOn = isYiglyKeyboardEnabled(context)
        viewModel.loadQuota()
        viewModel.refreshEmailVerified()
        // The first resume is right after the view model already loaded them.
        if (firstResume) firstResume = false else viewModel.loadDocuments()
    }

    var pendingDelete by remember { mutableStateOf<Document?>(null) }
    // The pop-up card, tapped while the pop-up is off: Play's disclosure before the phone's settings.
    var showPopupConsent by remember { mutableStateOf(false) }
    if (showPopupConsent) {
        AccessibilityConsentDialog(
            onDismiss = { showPopupConsent = false },
            onConfirm = {
                showPopupConsent = false
                openYiglyAccessibilitySettings(context)
            }
        )
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            if (state.emailUnverified) {
                item { VerifyEmailBanner(sent = state.verificationSent, onResend = viewModel::resendVerification) }
            }

            item { TopRow(state.photoUrl, state.firstName, state.quota, onProfileClick, onUpgradeClick) }

            item { Reveal(0) { Greeting(state.firstName) } }

            item {
                Reveal(1) {
                    if (accessibilityOn) {
                        AssistantCard(
                            enabled = settings.assistantEnabled,
                            onToggle = viewModel::setAssistantEnabled
                        )
                    } else {
                        FinishSetupCard(onFinishSetup)
                    }
                }
            }

            item { Reveal(1) { KeyboardHomeCard(enabled = keyboardOn, onClick = onKeyboardClick) } }

            item {
                Reveal(1) {
                    PopupAccessCard(
                        enabled = accessibilityOn,
                        onClick = {
                            when (PopupAccessTap.whenPopupIs(accessibilityOn)) {
                                PopupAccessTap.ASK_CONSENT -> showPopupConsent = true
                                PopupAccessTap.OPEN_SETTINGS -> openYiglyAccessibilitySettings(context)
                            }
                        }
                    )
                }
            }

            item {
                Reveal(2) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .clickable(onClick = onNewDocumentClick)
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Icon(Icons.Filled.Edit, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                        Text(
                            stringResource(R.string.s_write_hint),
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            item { Reveal(3) { QuickActions(extrasLocked = state.quota?.extrasUsedUp() == true, onToolClick = onToolClick) } }

            state.quota?.takeIf { it.isUnlimited() || it.hasWordLimit() }?.let { quota -> item { Reveal(4) { UsageRow(quota) } } }

            item {
                Reveal(5) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(stringResource(R.string.s_recent_drafts), style = MaterialTheme.typography.titleMedium)
                    }
                }
            }

            if (state.documents.isEmpty()) {
                item {
                    EmptyDrafts()
                }
            } else {
                items(state.documents.take(5), key = { it.id }) { doc ->
                    DraftRow(
                        doc = doc,
                        onClick = { onDocumentClick(doc.id) },
                        onLongClick = { pendingDelete = doc }
                    )
                }
            }
        }
    }

    pendingDelete?.let { doc ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text(doc.title.ifBlank { stringResource(R.string.s_untitled) }) },
            text = { Text(stringResource(R.string.delete_document_message)) },
            confirmButton = {
                TextButton(onClick = { viewModel.deleteDocument(doc.id); pendingDelete = null }) {
                    Text(stringResource(R.string.delete), color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text(stringResource(R.string.s_cancel)) }
            }
        )
    }
}

/** Fades and slides a block in, each one a little later than the one before. */
@Composable
private fun Reveal(index: Int, content: @Composable () -> Unit) {
    var shown by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(Unit) {
        kotlinx.coroutines.delay(index * 40L)
        shown = true
    }
    AnimatedVisibility(
        visible = shown,
        enter = fadeIn(tween(350)) + slideInVertically(tween(350)) { it / 8 }
    ) { content() }
}

/** Slim banner for email accounts that aren't verified yet (docs/design/SIGN_IN.md). */
@Composable
private fun VerifyEmailBanner(sent: Boolean, onResend: () -> Unit) {
    BwTheme {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(BwSmallShape)
                .background(bw.panel)
                .border(1.dp, bw.line, BwSmallShape)
                .padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                stringResource(if (sent) R.string.s_verify_sent else R.string.s_verify_banner),
                style = MaterialTheme.typography.bodySmall,
                color = bw.ink,
                modifier = Modifier.weight(1f).padding(vertical = 6.dp)
            )
            if (!sent) {
                TextButton(onClick = onResend) {
                    Text(
                        stringResource(R.string.s_verify_resend),
                        style = MaterialTheme.typography.labelLarge,
                        color = bw.ink,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
    }
}

@Composable
private fun TopRow(
    photoUrl: String?,
    firstName: String?,
    quota: UserQuota?,
    onProfileClick: () -> Unit,
    onUpgradeClick: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth().height(44.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clickable(onClick = onProfileClick),
            contentAlignment = Alignment.Center
        ) {
            if (photoUrl != null) {
                AsyncImage(
                    model = photoUrl,
                    contentDescription = stringResource(R.string.s_open_account),
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                Text(
                    text = firstName?.take(1)?.uppercase() ?: "Y",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }
        if (quota == null || !quota.isUnlimited()) {
            Text(
                text = stringResource(R.string.s_upgrade_chip),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(MaterialTheme.colorScheme.primaryContainer)
                    .clickable(onClick = onUpgradeClick)
                    .padding(horizontal = 14.dp, vertical = 8.dp)
            )
        }
    }
}

@Composable
private fun Greeting(firstName: String?) {
    Column {
        Text(
            text = "བཀྲ་ཤིས་བདེ་ལེགས།",
            style = MaterialTheme.typography.titleMedium.copy(fontFamily = TibetanFontFamily),
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = if (firstName != null) stringResource(R.string.s_greeting_name, firstName) else stringResource(R.string.s_greeting_plain),
            style = MaterialTheme.typography.headlineMedium
        )
    }
}

@Composable
private fun AssistantCard(enabled: Boolean, onToggle: (Boolean) -> Unit) {
    // White card, blue when on (green is kept for writing fixes).
    val accent = if (enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    val tile = if (enabled) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
            .clickable { onToggle(!enabled) }
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Box(
            Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(tile),
            contentAlignment = Alignment.Center
        ) { Text("Y", color = accent, fontWeight = FontWeight.Bold) }
        Column(Modifier.weight(1f)) {
            Text(
                stringResource(if (enabled) R.string.s_assistant_on else R.string.s_assistant_off),
                style = MaterialTheme.typography.titleSmall
            )
            Text(
                stringResource(if (enabled) R.string.s_assistant_on_desc else R.string.s_assistant_off_desc),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Switch(
            checked = enabled,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedTrackColor = MaterialTheme.colorScheme.primary,
                checkedThumbColor = MaterialTheme.colorScheme.background,
                uncheckedTrackColor = MaterialTheme.colorScheme.outline,
                uncheckedThumbColor = MaterialTheme.colorScheme.surface,
                uncheckedBorderColor = androidx.compose.ui.graphics.Color.Transparent
            )
        )
    }
}

@Composable
private fun FinishSetupCard(onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.primaryContainer)
            .padding(16.dp)
    ) {
        Text(stringResource(R.string.s_finish_setup), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
        Text(
            stringResource(R.string.s_finish_setup_desc),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onPrimaryContainer,
            modifier = Modifier.padding(top = 4.dp, bottom = 12.dp)
        )
        YiglyButton(stringResource(R.string.s_open_settings), onClick, modifier = Modifier.height(46.dp))
    }
}

@Composable
private fun QuickActions(extrasLocked: Boolean, onToolClick: (QuickTool) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            QuickTile(Icons.Filled.Check, stringResource(R.string.s_qa_check), Modifier.weight(1f).fillMaxHeight(), beta = QuickTool.CHECK.isBeta) { onToolClick(QuickTool.CHECK) }
            QuickTile(Icons.Filled.Work, stringResource(R.string.s_qa_tone), Modifier.weight(1f).fillMaxHeight(), locked = extrasLocked, beta = QuickTool.TONE.isBeta) { onToolClick(QuickTool.TONE) }
        }
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            QuickTile(Icons.Filled.Translate, stringResource(R.string.s_qa_translate), Modifier.weight(1f).fillMaxHeight(), locked = extrasLocked, beta = QuickTool.TRANSLATE.isBeta) { onToolClick(QuickTool.TRANSLATE) }
            QuickTile(Icons.Filled.AutoAwesome, stringResource(R.string.s_qa_humanize), Modifier.weight(1f).fillMaxHeight(), beta = QuickTool.HUMANIZE.isBeta) { onToolClick(QuickTool.HUMANIZE) }
        }
    }
}

/** [locked]: today's words for Rewrite/Translate/Write are used up; the tile still opens the upgrade notice. */
@Composable
private fun QuickTile(icon: ImageVector, label: String, modifier: Modifier, locked: Boolean = false, beta: Boolean = false, onClick: () -> Unit) {
    // "Translate, beta" for TalkBack; the pill itself is hidden from it.
    val spoken = if (beta) betaDescription(label) else null
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
            .background(MaterialTheme.extra.card)
            .clickable(onClick = onClick)
            .then(if (spoken != null) Modifier.semantics { contentDescription = spoken } else Modifier)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Icon(icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(22.dp))
            if (locked) {
                Icon(
                    Icons.Filled.Lock,
                    contentDescription = stringResource(R.string.a_extras_locked),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(16.dp)
                )
            }
        }
        // The pill sits after the name, or under it when the tile is too narrow for both (Tibetan).
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.CenterVertically
        ) {
            Text(label, style = MaterialTheme.typography.titleSmall)
            if (beta) BetaBadge(color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun UsageRow(quota: UserQuota) {
    val allowance = quota.allowance
    if (allowance != null) {
        AllowanceRow(quota, allowance)
        return
    }
    val unlimited = quota.isUnlimited()
    Column {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                planLabel(quota.plan),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = wordUsageText(quota),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        if (!unlimited) {
            Spacer(Modifier.height(6.dp))
            UsageBar(fraction = quota.getUsagePercentage() / 100f)
        }
        wordExtrasText(quota)?.let { extras ->
            Text(
                text = extras,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 6.dp)
            )
        }
    }
}

/** The new plans' meter: plan, what is left in English words and Tibetan syllables, one bar. */
@Composable
private fun AllowanceRow(quota: UserQuota, allowance: WordAllowance) {
    Column {
        Text(
            planLabel(quota.plan),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = allowanceLeftText(allowance),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp)
        )
        Spacer(Modifier.height(6.dp))
        UsageBar(fraction = allowance.usedFraction)
    }
}

@Composable
private fun DraftRow(doc: Document, onClick: () -> Unit, onLongClick: () -> Unit) {
    val context = LocalContext.current
    val title = doc.title.ifBlank { stringResource(R.string.s_untitled) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(vertical = 6.dp)
    ) {
        Text(
            text = title,
            style = if (title.hasTibetan()) MaterialTheme.typography.titleMedium.copy(fontFamily = TibetanFontFamily)
            else MaterialTheme.typography.titleMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        if (doc.preview.isNotBlank()) {
            Text(
                text = doc.preview,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Text(
            text = stringResource(R.string.s_edited, doc.getFormattedLastEdited(context)),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp)
        )
        Spacer(Modifier.height(8.dp))
        Box(Modifier.fillMaxWidth().height(1.dp).background(MaterialTheme.colorScheme.outline))
    }
}

@Composable
private fun EmptyDrafts() {
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(Icons.Filled.Notes, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(32.dp))
        Text(stringResource(R.string.s_no_drafts), style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 8.dp))
        Text(
            stringResource(R.string.s_no_drafts_desc),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
