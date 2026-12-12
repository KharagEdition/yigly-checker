package com.kharagedition.yiglychecker.presentation.screens.document

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoFixHigh
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.domain.model.formatCount
import com.kharagedition.yiglychecker.presentation.assistant.AssistantSheet
import com.kharagedition.yiglychecker.presentation.components.BetaBadge
import com.kharagedition.yiglychecker.presentation.components.YiglyTopBar
import com.kharagedition.yiglychecker.presentation.components.betaDescription
import com.kharagedition.yiglychecker.presentation.components.isBeta
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.ui.theme.tibetanAware

/**
 * The editor: a title, the text, and the same checker as the floating button. The bottom bar opens
 * the assistant sheet on the tab the person picked; mistakes are underlined while they write.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DocumentScreen(
    onBackClick: () -> Unit,
    onUpgradeClick: () -> Unit,
    onProfileClick: (() -> Unit)? = null,
    viewModel: DocumentViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    val session by viewModel.session.state.collectAsState()
    var confirmLeave by remember { mutableStateOf(false) }
    val maxChars = remember { viewModel.maxChars }

    fun leave() {
        if (state.hasUnsavedChanges) confirmLeave = true else onBackClick()
    }
    BackHandler(enabled = state.sheetTab == null) { leave() }

    val doc = state.document
    val issueRanges = remember(session.issues, session.text) {
        session.issues.mapNotNull { issue ->
            val s = issue.start.coerceIn(0, session.text.length)
            val e = issue.end.coerceIn(s, session.text.length)
            // An insertion has no characters, so mark the character before it.
            if (e > s) s until e else if (s > 0) (s - 1) until s else null
        }
    }
    val issueColor = MaterialTheme.colorScheme.error

    // The keyboard and the assistant sheet take turns: both at once overlap at the bottom of the
    // screen. Opening the sheet hides the keyboard (and drops focus, so it does not come back on
    // its own); tapping the text or the keyboard coming up closes the sheet.
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    val sheetOpen = state.sheetTab != null
    LaunchedEffect(sheetOpen) {
        if (sheetOpen) {
            keyboard?.hide()
            focusManager.clearFocus(force = true)
        }
    }
    val imeVisible = WindowInsets.isImeVisible
    LaunchedEffect(imeVisible) {
        if (imeVisible && state.sheetTab != null) viewModel.closeSheet()
    }
    val closeSheetOnFocus = Modifier.onFocusChanged { focus ->
        if (focus.isFocused && state.sheetTab != null) viewModel.closeSheet()
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(Modifier.fillMaxSize()) {
            Column(Modifier.fillMaxSize().imePadding()) {
                YiglyTopBar(
                    title = if (doc.id.isBlank() && doc.title.isBlank()) stringResource(R.string.s_editor_new) else "",
                    onBack = ::leave,
                    actions = {
                        Text(
                            text = when {
                                state.isSaving -> stringResource(R.string.s_saving)
                                state.hasUnsavedChanges -> stringResource(R.string.s_unsaved)
                                else -> stringResource(R.string.s_saved)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        TextButton(
                            onClick = { viewModel.saveDocument() },
                            enabled = state.hasUnsavedChanges && !state.isSaving
                        ) { Text(stringResource(R.string.s_save)) }
                    }
                )

                if (state.isLoading) {
                    Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                } else {
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 20.dp)
                    ) {
                        BasicTextField(
                            value = doc.title,
                            onValueChange = viewModel::updateTitle,
                            textStyle = tibetanAware(doc.title, MaterialTheme.typography.headlineSmall)
                                .copy(color = MaterialTheme.colorScheme.onBackground),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            decorationBox = { inner ->
                                Box {
                                    if (doc.title.isEmpty()) {
                                        Text(
                                            stringResource(R.string.s_title_hint),
                                            style = MaterialTheme.typography.headlineSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    inner()
                                }
                            },
                            modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp).then(closeSheetOnFocus)
                        )

                        // The field is the editor's own: typing changes it first, and the view model
                        // follows. Text set from outside (load, restore, the sheet) comes in only when
                        // contentVersion changes, so a late state never resets what is being typed.
                        var field by remember { mutableStateOf(TextFieldValue(doc.content, TextRange(doc.content.length))) }
                        var seenVersion by remember { mutableIntStateOf(state.contentVersion) }
                        editorFieldAfter(field, seenVersion, doc.content, state.contentVersion)?.let {
                            field = it
                            seenVersion = state.contentVersion
                        }
                        BasicTextField(
                            value = field,
                            onValueChange = {
                                field = it
                                viewModel.updateContent(it.text)
                            },
                            textStyle = tibetanAware(doc.content, MaterialTheme.typography.bodyLarge)
                                .copy(
                                    color = MaterialTheme.colorScheme.onBackground,
                                    lineHeight = MaterialTheme.typography.bodyLarge.fontSize * 1.7f
                                ),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            visualTransformation = IssueUnderline(issueRanges, issueColor),
                            decorationBox = { inner ->
                                Box(Modifier.padding(bottom = 24.dp)) {
                                    if (field.text.isEmpty()) {
                                        Text(
                                            stringResource(R.string.s_body_hint),
                                            style = MaterialTheme.typography.bodyLarge,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    inner()
                                }
                            },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 360.dp).padding(top = 4.dp).then(closeSheetOnFocus)
                        )
                    }
                }

                // What Yigly found: tapping it opens the Review tab.
                val count = session.issues.size
                if (session.showsIssues) {
                    Text(
                        text = pluralStringResource(R.plurals.s_suggestions_count, count, count),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier
                            .padding(horizontal = 20.dp, vertical = 6.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(MaterialTheme.colorScheme.primaryContainer)
                            .clickable { viewModel.openSheet(AssistantTab.REVIEW) }
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    )
                }

                // "320 / 500": the plan checks this many characters at a time. Only when the plan has a cap.
                if (maxChars != null && !state.isLoading) {
                    val length = doc.content.length
                    val over = length > maxChars
                    Text(
                        text = stringResource(
                            if (over) R.string.s_char_count_over else R.string.s_char_count,
                            formatCount(length),
                            formatCount(maxChars)
                        ),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (over) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.End,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp)
                    )
                }

                ToolBar(
                    count = if (session.showsIssues) count else 0,
                    onCheck = { viewModel.openSheet(AssistantTab.REVIEW) },
                    onTone = { viewModel.openSheet(AssistantTab.REWRITE) },
                    onTranslate = { viewModel.openSheet(AssistantTab.TRANSLATE) },
                    onHumanize = { viewModel.openSheet(AssistantTab.HUMANIZE) }
                )
            }

            if (state.sheetTab != null) {
                AssistantSheet(
                    controller = viewModel.controller,
                    onWriteText = { edit -> viewModel.replaceContent(edit.after); true },
                    onUpgrade = {
                        viewModel.closeSheet()
                        onUpgradeClick()
                    },
                    onClose = viewModel::closeSheet,
                    onOpenProfile = onProfileClick?.let { open -> { viewModel.closeSheet(); open() } }
                )
            }
        }
    }

    state.error?.let { message ->
        AlertDialog(
            onDismissRequest = viewModel::clearError,
            confirmButton = { TextButton(onClick = viewModel::clearError) { Text(stringResource(R.string.s_done)) } },
            text = { Text(stringResource(message)) }
        )
    }

    if (confirmLeave) {
        AlertDialog(
            onDismissRequest = { confirmLeave = false },
            title = { Text(stringResource(R.string.s_leave_title)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmLeave = false
                    viewModel.saveDocument(onSaved = onBackClick)
                }) { Text(stringResource(R.string.s_leave_save)) }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = { confirmLeave = false; onBackClick() }) {
                        Text(stringResource(R.string.s_leave_discard), color = MaterialTheme.colorScheme.error)
                    }
                    TextButton(onClick = { confirmLeave = false }) { Text(stringResource(R.string.s_leave_stay)) }
                }
            }
        )
    }
}

@Composable
private fun ToolBar(count: Int, onCheck: () -> Unit, onTone: () -> Unit, onTranslate: () -> Unit, onHumanize: () -> Unit) {
    Surface(color = MaterialTheme.extra.card, contentColor = MaterialTheme.colorScheme.onSurface, tonalElevation = 2.dp) {
        Row(
            modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 8.dp, vertical = 6.dp),
            // Four equal shares: a long name (or the Tibetan Beta pill) in one tool cannot squeeze the next.
            verticalAlignment = Alignment.Top
        ) {
            Tool(Icons.Filled.CheckCircle, stringResource(R.string.s_tool_check), onCheck, Modifier.weight(1f), badge = count, beta = AssistantTab.REVIEW.isBeta)
            Tool(Icons.Filled.Tune, stringResource(R.string.s_tool_tone), onTone, Modifier.weight(1f), beta = AssistantTab.REWRITE.isBeta)
            Tool(Icons.Filled.Translate, stringResource(R.string.s_tool_translate), onTranslate, Modifier.weight(1f), beta = AssistantTab.TRANSLATE.isBeta)
            Tool(Icons.Filled.AutoFixHigh, stringResource(R.string.s_tool_humanize), onHumanize, Modifier.weight(1f), beta = AssistantTab.HUMANIZE.isBeta)
        }
    }
}

@Composable
private fun Tool(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, badge: Int = 0, beta: Boolean = false) {
    // "Translate, beta" for TalkBack; the pill itself is hidden from it.
    val spoken = if (beta) betaDescription(label) else null
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .then(if (spoken != null) Modifier.semantics { contentDescription = spoken } else Modifier)
            .padding(horizontal = 2.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(24.dp))
            if (badge > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .size(10.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(MaterialTheme.colorScheme.error)
                )
            }
        }
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        // Under the name: the four tools share one row, there is no room beside it.
        if (beta) BetaBadge(color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 2.dp))
    }
}

/** Underlines the ranges Yigly flagged; the text itself is unchanged so cursor offsets stay the same. */
private class IssueUnderline(private val ranges: List<IntRange>, private val color: Color) : VisualTransformation {
    override fun filter(text: AnnotatedString): TransformedText {
        val styled = buildAnnotatedString {
            append(text.text)
            for (r in ranges) {
                if (r.first >= 0 && r.last < text.length) {
                    addStyle(SpanStyle(textDecoration = TextDecoration.Underline, color = color), r.first, r.last + 1)
                }
            }
        }
        return TransformedText(styled, OffsetMapping.Identity)
    }
}

/**
 * The editor's field after the view model's state arrives, or null to keep the field as it is.
 *
 * The field changes only when [version] (DocumentState.contentVersion) differs from the one the
 * field last took, that is when the text was set from outside the editor. Comparing the text
 * instead (`field.text != content`) broke typing: the state reaches the screen through
 * collectAsState a frame after onValueChange, so for one recomposition the field held "T" while
 * the state still said "". The field was reset to "" and then to "T" with a new TextFieldValue,
 * which drops the keyboard's composing region and moves the cursor to the end; the keyboard then
 * committed its composing "T" again, and "This" became "TThis".
 */
internal fun editorFieldAfter(field: TextFieldValue, seenVersion: Int, content: String, version: Int): TextFieldValue? {
    if (version == seenVersion) return null
    if (field.text == content) return field
    return TextFieldValue(content, TextRange(content.length))
}
