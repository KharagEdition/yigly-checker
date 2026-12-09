package com.kharagedition.yiglychecker.presentation.screens.setup

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.presentation.components.AccessibilityConsentDialog
import com.kharagedition.yiglychecker.presentation.components.YiglyButton
import com.kharagedition.yiglychecker.presentation.components.openAccessibilitySettingsWithConsent
import com.kharagedition.yiglychecker.utils.isAccessibilityServiceEnabled
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.domain.model.ProfileOptions
import com.kharagedition.yiglychecker.keyboard.core.HelpFocus
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor

/**
 * First-run setup (docs/design/KEYBOARD-FEATURE-PLAN.md, H1): a few short questions, each changing a
 * real setting the moment it is answered, then turning Yigly on in Accessibility, then a "ready" card
 * that lists what is set, each line with Change. A progress bar and Skip on every step. The answers
 * stay on the phone, except the Rewrite style, which is the account setting Settings already saves.
 */
@Composable
fun SetupScreen(
    onContinue: () -> Unit,
    onSkip: () -> Unit,
    viewModel: SetupViewModel = hiltViewModel()
) {
    val context = LocalContext.current
    val ui by viewModel.state.collectAsState()
    val flow = ui.flow
    var accessibilityOn by remember { mutableStateOf(isAccessibilityServiceEnabled(context)) }
    var showConsent by remember { mutableStateOf(false) }

    // The user comes back from the Accessibility settings: look again.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        val on = isAccessibilityServiceEnabled(context)
        if (on && !accessibilityOn) Analytics.track("assistant_permission_granted", mapOf("permission" to "accessibility"))
        accessibilityOn = on
    }

    // System back goes to the step before; on the first step it leaves as before.
    BackHandler(enabled = SetupFlow.back(flow) != null) { viewModel.back() }

    val (index, total) = SetupFlow.position(flow)
    val progress by animateFloatAsState(index.toFloat() / total, tween(300), label = "setupProgress")
    val ready = flow.step == SetupStep.READY

    BwTheme {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(bw.paper)
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().height(48.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (SetupFlow.back(flow) != null) {
                    IconButton(onClick = { viewModel.back() }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.p_back), tint = bw.ink)
                    }
                }
                if (!ready) {
                    Text(
                        text = stringResource(R.string.s_setup_step, index, total),
                        fontSize = 13.sp,
                        color = bw.ink3,
                        modifier = Modifier.padding(start = 4.dp)
                    )
                }
                Spacer(Modifier.weight(1f))
                if (!ready && flow.step != SetupStep.ASSISTANT) {
                    TextButton(onClick = viewModel::next) { Text(stringResource(R.string.su_skip), color = bw.ink2) }
                }
            }

            Box(
                Modifier
                    .padding(top = 4.dp, bottom = 24.dp)
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(bw.line)
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(progress)
                        .fillMaxHeight()
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary)
                )
            }

            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                when (flow.step) {
                    SetupStep.LANGUAGES -> Question(stringResource(R.string.su_lang_title), stringResource(R.string.su_lang_sub)) {
                        Choice(stringResource(R.string.su_lang_tibetan), null, flow.languages == WritingLanguages.TIBETAN) { viewModel.chooseLanguages(WritingLanguages.TIBETAN) }
                        Choice(stringResource(R.string.su_lang_english), null, flow.languages == WritingLanguages.ENGLISH) { viewModel.chooseLanguages(WritingLanguages.ENGLISH) }
                        Choice(stringResource(R.string.su_lang_both), stringResource(R.string.su_lang_both_desc), flow.languages == WritingLanguages.BOTH) { viewModel.chooseLanguages(WritingLanguages.BOTH) }
                    }
                    SetupStep.LAYOUT -> Question(stringResource(R.string.su_layout_title), stringResource(R.string.su_layout_sub)) {
                        val chosen = flow.wylie ?: if (flow.fromSummary) ui.settings.wylie else null
                        Choice(stringResource(R.string.su_layout_standard), stringResource(R.string.su_layout_standard_desc), chosen == false) { viewModel.chooseWylie(false) }
                        Choice(stringResource(R.string.su_layout_wylie), stringResource(R.string.su_layout_wylie_desc), chosen == true) { viewModel.chooseWylie(true) }
                    }
                    SetupStep.HELP -> Question(stringResource(R.string.su_help_title), stringResource(R.string.su_help_sub)) {
                        val chosen = flow.help ?: if (flow.fromSummary) ui.settings.help else null
                        HelpFocus.entries.forEach { h ->
                            Choice(stringResource(helpLabel(h)), stringResource(helpDescription(h)), chosen == h) { viewModel.chooseHelp(h) }
                        }
                    }
                    SetupStep.STYLE -> Question(stringResource(R.string.su_style_title), stringResource(R.string.su_style_sub)) {
                        val chosen = flow.rewriteStyle ?: if (flow.fromSummary) ui.settings.rewriteStyle else null
                        ProfileOptions.REWRITE_STYLES.forEach { style ->
                            Choice(stringResource(SetupViewModel.rewriteStyleLabel(style)), null, chosen == style) { viewModel.chooseRewriteStyle(style) }
                        }
                    }
                    SetupStep.ASSISTANT -> {
                        Title(stringResource(R.string.s_setup_title), stringResource(R.string.s_setup_sub))
                        StepCard(done = accessibilityOn, onOpenSettings = { showConsent = true })
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, bw.line, RoundedCornerShape(14.dp))
                                .padding(16.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Icon(Icons.Filled.Lock, null, tint = bw.ink2, modifier = Modifier.size(20.dp))
                            Text(stringResource(R.string.s_setup_privacy), fontSize = 13.sp, lineHeight = 18.sp, color = bw.ink2)
                        }
                    }
                    SetupStep.READY -> ReadyCard(ui, accessibilityOn, onChange = viewModel::change)
                }
                Spacer(Modifier.height(8.dp))
            }

            val buttonText = when {
                ready -> stringResource(R.string.su_start)
                flow.step == SetupStep.ASSISTANT && !accessibilityOn -> stringResource(R.string.s_skip_now)
                else -> stringResource(R.string.su_next)
            }
            PrimaryButton(
                text = buttonText,
                onClick = if (ready) onContinue else viewModel::next,
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp)
            )
            if (flow.step == SetupStep.LANGUAGES && !flow.fromSummary) {
                TextButton(onClick = onSkip, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                    Text(stringResource(R.string.su_later), color = bw.ink2)
                }
            }
        }
    }

    if (showConsent) {
        AccessibilityConsentDialog(
            onDismiss = { showConsent = false },
            onConfirm = {
                showConsent = false
                openAccessibilitySettingsWithConsent(context)
            }
        )
    }
}

private fun helpLabel(h: HelpFocus) = when (h) {
    HelpFocus.SPELLING -> R.string.su_help_spelling
    HelpFocus.TONE -> R.string.su_help_tone
    HelpFocus.TRANSLATE -> R.string.su_help_translate
}

private fun helpDescription(h: HelpFocus) = when (h) {
    HelpFocus.SPELLING -> R.string.su_help_spelling_desc
    HelpFocus.TONE -> R.string.su_help_tone_desc
    HelpFocus.TRANSLATE -> R.string.su_help_translate_desc
}

@Composable
private fun Title(title: String, sub: String) {
    Text(
        title,
        style = textStyleFor(title, TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 28.sp)),
        color = bw.ink,
        modifier = Modifier.semantics { heading() }
    )
    Text(sub, style = textStyleFor(sub, TextStyle(fontSize = 15.sp, lineHeight = 21.sp)), color = bw.ink2, modifier = Modifier.padding(bottom = 8.dp))
}

@Composable
private fun Question(title: String, sub: String, choices: @Composable () -> Unit) {
    Title(title, sub)
    choices()
}

/** One answer: a card with a title and an optional line under it; the chosen one has an Ink border. */
@Composable
private fun Choice(title: String, description: String?, selected: Boolean, onClick: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(if (selected) 2.dp else 1.dp, if (selected) bw.ink else bw.line, CardShape)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp, vertical = 12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                title,
                style = textStyleFor(title, TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium)),
                color = bw.ink,
                modifier = Modifier.weight(1f)
            )
            if (selected) Icon(Icons.Filled.Check, null, tint = bw.ink, modifier = Modifier.size(20.dp))
        }
        if (description != null) {
            Text(description, style = textStyleFor(description, TextStyle(fontSize = 13.sp, lineHeight = 18.sp)), color = bw.ink2)
        }
    }
}

/** "Your keyboard is ready": every setting setup touches, as it is saved now, each with Change. */
@Composable
private fun ReadyCard(ui: SetupUiState, accessibilityOn: Boolean, onChange: (SetupStep) -> Unit) {
    Title(stringResource(R.string.su_ready_title), stringResource(R.string.su_ready_sub))
    val s = ui.settings
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(horizontal = 16.dp, vertical = 4.dp)
    ) {
        ReadyRow(
            stringResource(R.string.su_ready_script),
            stringResource(if (s.script == TypingEngine.Script.ENGLISH) R.string.su_lang_english else R.string.su_lang_tibetan)
        ) { onChange(SetupStep.LANGUAGES) }
        if (s.script == TypingEngine.Script.TIBETAN) {
            HorizontalDivider(color = bw.line)
            ReadyRow(
                stringResource(R.string.su_ready_layout),
                stringResource(if (s.wylie) R.string.su_layout_wylie else R.string.su_layout_standard)
            ) { onChange(SetupStep.LAYOUT) }
        }
        HorizontalDivider(color = bw.line)
        ReadyRow(
            stringResource(R.string.su_ready_help),
            s.help?.let { stringResource(helpLabel(it)) } ?: stringResource(R.string.su_not_chosen)
        ) { onChange(SetupStep.HELP) }
        HorizontalDivider(color = bw.line)
        ReadyRow(
            stringResource(R.string.su_ready_style),
            stringResource(SetupViewModel.rewriteStyleLabel(s.rewriteStyle)),
            note = if (ui.styleSaveFailed) stringResource(R.string.su_style_not_saved) else null
        ) { onChange(SetupStep.STYLE) }
        HorizontalDivider(color = bw.line)
        ReadyRow(
            stringResource(R.string.su_ready_assistant),
            stringResource(if (accessibilityOn) R.string.su_on else R.string.su_off)
        ) { onChange(SetupStep.ASSISTANT) }
    }
}

@Composable
private fun ReadyRow(label: String, value: String, note: String? = null, onChange: () -> Unit) {
    val changeLabel = stringResource(R.string.su_change)
    val changeCd = stringResource(R.string.su_change_cd, label)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = textStyleFor(label, TextStyle(fontSize = 13.sp, lineHeight = 18.sp)), color = bw.ink2)
            Text(value, style = textStyleFor(value, TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.Medium)), color = bw.ink)
            if (note != null) Text(note, style = textStyleFor(note, TextStyle(fontSize = 12.sp, lineHeight = 17.sp)), color = bw.ink3)
        }
        Text(
            changeLabel,
            color = MaterialTheme.colorScheme.primary,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier
                .clip(RoundedCornerShape(8.dp))
                .clickable(role = Role.Button, onClick = onChange)
                .semantics { contentDescription = changeCd }
                .padding(horizontal = 8.dp, vertical = 12.dp)
        )
    }
}

@Composable
private fun StepCard(done: Boolean, onOpenSettings: () -> Unit) {
    val borderColor by androidx.compose.animation.animateColorAsState(
        if (done) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primary,
        tween(300),
        label = "stepBorder"
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .animateContentSize()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(2.dp, borderColor, RoundedCornerShape(18.dp))
            .padding(18.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // The number turns into a tick.
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(CircleShape)
                .background(if (done) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center
        ) {
            AnimatedContent(
                targetState = done,
                transitionSpec = { (fadeIn(tween(200)) + scaleIn(tween(250))) togetherWith (fadeOut(tween(100)) + scaleOut(tween(100))) },
                label = "stepMark"
            ) { isDone ->
                if (isDone) {
                    Icon(Icons.Filled.Check, null, tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(20.dp))
                } else {
                    Text("1", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                }
            }
        }
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.s_setup_a11y_title), style = MaterialTheme.typography.titleMedium)
            Text(
                text = stringResource(R.string.s_setup_a11y_desc),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp, bottom = if (done) 0.dp else 14.dp)
            )
            if (!done) {
                YiglyButton(
                    text = stringResource(R.string.s_open_settings),
                    onClick = onOpenSettings,
                    modifier = Modifier.height(46.dp)
                )
            }
        }
    }
}
