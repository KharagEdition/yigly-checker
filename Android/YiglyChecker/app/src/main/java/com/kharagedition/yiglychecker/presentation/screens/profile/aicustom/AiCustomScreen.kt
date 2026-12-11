package com.kharagedition.yiglychecker.presentation.screens.profile.aicustom

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.remote.dto.ASSISTANT_ICONS
import com.kharagedition.yiglychecker.data.remote.dto.AssistPreset
import com.kharagedition.yiglychecker.data.remote.dto.CustomTone
import com.kharagedition.yiglychecker.data.remote.dto.MyAssistant
import com.kharagedition.yiglychecker.presentation.assistant.assistantIcon
import com.kharagedition.yiglychecker.presentation.screens.profile.BodyText
import com.kharagedition.yiglychecker.presentation.screens.profile.ChipGroup
import com.kharagedition.yiglychecker.presentation.screens.profile.Field
import com.kharagedition.yiglychecker.presentation.screens.profile.Hint
import com.kharagedition.yiglychecker.presentation.screens.profile.InkChip
import com.kharagedition.yiglychecker.presentation.screens.profile.InkTextField
import com.kharagedition.yiglychecker.presentation.screens.profile.SectionCard
import com.kharagedition.yiglychecker.presentation.screens.profile.TopBar
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw

/** What the edit dialog is editing: a tone or an assistant, new (id null) or existing. */
private sealed interface Editing {
    data class Tone(val tone: CustomTone?) : Editing
    data class Assistant(val assistant: MyAssistant?) : Editing
}

/**
 * Profile › My tones & assistants (A4, A5). Premium adds, edits and deletes; anyone sees what is
 * saved and can delete it all. One line says where it is kept.
 */
@Composable
fun AiCustomScreen(
    onBackClick: () -> Unit,
    onUpgradeClick: () -> Unit,
    viewModel: AiCustomViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    var editing by remember { mutableStateOf<Editing?>(null) }
    var confirmDeleteAll by remember { mutableStateOf(false) }
    var notes by remember(state.prefs.notes) { mutableStateOf(state.prefs.notes) }
    val prefs = state.prefs
    val limits = prefs.limitsOrDefault
    val readOnly = state.readOnly

    // A save that went through closes the dialog.
    LaunchedEffect(state.saved) { if (state.saved) editing = null }

    BwTheme {
        Column(Modifier.fillMaxSize().background(bw.paper)) {
            TopBar(title = stringResource(R.string.ai_custom_title), onBack = onBackClick)
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .navigationBarsPadding()
                    .imePadding(),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Hint(stringResource(R.string.ai_custom_privacy))

                if (readOnly && !state.loading) {
                    SectionCard(title = stringResource(R.string.ai_custom_premium_title)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.WorkspacePremium, null, tint = bw.ink, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.size(8.dp))
                            BodyText(stringResource(R.string.ai_custom_premium_desc))
                        }
                        PrimaryButton(stringResource(R.string.a_upgrade), onUpgradeClick, modifier = Modifier.padding(top = 12.dp))
                    }
                }
                state.error?.let { BodyText(it, color = bw.ink) }
                state.problem?.let { BodyText(stringResource(problemText(it), state.problemLimit), color = bw.ink) }

                // My tones
                SectionCard(
                    title = stringResource(R.string.ai_custom_tones),
                    status = "${prefs.toneList.size}/${limits.tones}",
                    subtitle = stringResource(R.string.ai_custom_tones_desc),
                    beta = true
                ) {
                    prefs.toneList.forEachIndexed { i, tone ->
                        if (i > 0) HorizontalDivider(color = bw.line)
                        ItemRow(
                            title = tone.name,
                            body = tone.instruction,
                            readOnly = readOnly,
                            onEdit = { editing = Editing.Tone(tone) },
                            onDelete = { tone.id?.let(viewModel::deleteTone) }
                        )
                    }
                    if (prefs.toneList.isEmpty()) Hint(stringResource(R.string.ai_custom_none))
                    if (!readOnly && prefs.toneList.size < limits.tones) {
                        SecondaryButton(stringResource(R.string.ai_custom_add_tone), { editing = Editing.Tone(null) }, modifier = Modifier.padding(top = 10.dp))
                    }
                }

                // Grammar notes
                SectionCard(title = stringResource(R.string.ai_custom_notes), subtitle = stringResource(R.string.ai_custom_notes_desc)) {
                    if (readOnly) {
                        BodyText(prefs.notes.ifBlank { stringResource(R.string.ai_custom_none) })
                    } else {
                        InkTextField(
                            value = notes,
                            onValueChange = { notes = it.take(limits.grammarNotes) },
                            placeholder = stringResource(R.string.ai_custom_notes_hint),
                            minLines = 2,
                            label = stringResource(R.string.ai_custom_notes)
                        )
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
                            Hint("${notes.length}/${limits.grammarNotes}", Modifier.weight(1f))
                            PrimaryButton(
                                stringResource(R.string.ai_custom_save),
                                { viewModel.saveGrammarNotes(notes) },
                                enabled = notes.trim() != prefs.notes && !state.saving
                            )
                        }
                    }
                }

                // My assistants
                SectionCard(
                    title = stringResource(R.string.ai_custom_assistants),
                    status = "${prefs.assistantList.size}/${limits.assistants}",
                    subtitle = stringResource(R.string.ai_custom_assistants_desc),
                    beta = true
                ) {
                    prefs.assistantList.forEachIndexed { i, a ->
                        if (i > 0) HorizontalDivider(color = bw.line)
                        ItemRow(
                            title = a.name,
                            body = if (a.presetId != null) state.presets.firstOrNull { it.id == a.presetId }?.description.orEmpty()
                            else a.instruction,
                            icon = a.icon,
                            readOnly = readOnly,
                            onEdit = { editing = Editing.Assistant(a) },
                            onDelete = { a.id?.let(viewModel::deleteAssistant) }
                        )
                    }
                    if (prefs.assistantList.isEmpty()) Hint(stringResource(R.string.ai_custom_none))
                    if (!readOnly && prefs.assistantList.size < limits.assistants) {
                        if (state.presets.isNotEmpty()) {
                            Spacer(Modifier.height(10.dp))
                            Hint(stringResource(R.string.ai_custom_presets))
                            Spacer(Modifier.height(6.dp))
                            ChipGroup {
                                state.presets.forEach { p -> InkChip(p.name, selected = false, single = false) { viewModel.addPreset(p) } }
                            }
                        }
                        SecondaryButton(stringResource(R.string.ai_custom_add_assistant), { editing = Editing.Assistant(null) }, modifier = Modifier.padding(top = 10.dp))
                    }
                }

                // Anyone can delete what is saved (also after Premium ended).
                if (!prefs.isEmpty) {
                    TextButton(onClick = { confirmDeleteAll = true }) {
                        Text(stringResource(R.string.ai_custom_delete_all), color = bw.ink)
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }

        // Why the last save failed, shown inside the open dialog too (the screen behind it is covered).
        val message = state.problem?.let { stringResource(problemText(it), state.problemLimit) } ?: state.error
        when (val e = editing) {
            is Editing.Tone -> ToneDialog(e.tone, limits.toneName, limits.instruction, state.saving, message, onDismiss = { editing = null; viewModel.clearProblem() }) { name, instruction ->
                viewModel.saveTone(e.tone?.id, name, instruction)
            }
            is Editing.Assistant -> AssistantDialog(e.assistant, limits.assistantName, limits.assistantInstruction, state.saving, message, onDismiss = { editing = null; viewModel.clearProblem() }) { name, icon, instruction ->
                viewModel.saveAssistant(e.assistant?.id, name, icon, instruction)
            }
            null -> Unit
        }

        if (confirmDeleteAll) {
            AlertDialog(
                onDismissRequest = { confirmDeleteAll = false },
                title = { Text(stringResource(R.string.ai_custom_delete_all_title)) },
                text = { Text(stringResource(R.string.ai_custom_delete_all_desc)) },
                confirmButton = {
                    TextButton(onClick = { confirmDeleteAll = false; viewModel.deleteAll() }) {
                        Text(stringResource(R.string.ai_custom_delete_all_confirm), color = bw.ink)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { confirmDeleteAll = false }) { Text(stringResource(R.string.ai_custom_cancel), color = bw.ink2) }
                }
            )
        }
    }
}

@Composable
private fun ItemRow(title: String, body: String, readOnly: Boolean, onEdit: () -> Unit, onDelete: () -> Unit, icon: String? = null) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) {
            Icon(assistantIcon(icon), null, tint = bw.ink2, modifier = Modifier.size(20.dp))
            Spacer(Modifier.size(10.dp))
        }
        Column(Modifier.weight(1f)) {
            BodyText(title, color = bw.ink)
            if (body.isNotBlank()) Hint(body)
        }
        if (!readOnly) {
            IconButton(onClick = onEdit) { Icon(Icons.Filled.Edit, stringResource(R.string.ai_custom_edit, title), tint = bw.ink2) }
            IconButton(onClick = onDelete) { Icon(Icons.Filled.Delete, stringResource(R.string.ai_custom_delete, title), tint = bw.ink2) }
        }
    }
}

@Composable
private fun ToneDialog(tone: CustomTone?, nameMax: Int, instructionMax: Int, saving: Boolean, message: String?, onDismiss: () -> Unit, onSave: (String, String) -> Unit) {
    var name by remember { mutableStateOf(tone?.name.orEmpty()) }
    var instruction by remember { mutableStateOf(tone?.instruction.orEmpty()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(if (tone == null) R.string.ai_custom_add_tone else R.string.ai_custom_edit_tone)) },
        text = {
            Column {
                message?.let { BodyText(it, color = bw.ink, modifier = Modifier.padding(bottom = 8.dp)) }
                Field(stringResource(R.string.ai_custom_name)) {
                    InkTextField(name, { name = oneLine(it).take(nameMax) }, placeholder = stringResource(R.string.ai_custom_tone_name_hint))
                    Hint("${name.length}/$nameMax")
                }
                Field(stringResource(R.string.ai_custom_instruction)) {
                    InkTextField(instruction, { instruction = it.take(instructionMax) }, placeholder = stringResource(R.string.ai_custom_tone_hint), minLines = 3)
                    Hint("${instruction.length}/$instructionMax")
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(name, instruction) }, enabled = !saving && name.isNotBlank() && instruction.isNotBlank()) {
                Text(stringResource(R.string.ai_custom_save), color = bw.ink)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.ai_custom_cancel), color = bw.ink2) } }
    )
}

@Composable
private fun AssistantDialog(
    assistant: MyAssistant?,
    nameMax: Int,
    instructionMax: Int,
    saving: Boolean,
    message: String?,
    onDismiss: () -> Unit,
    onSave: (String, String, String) -> Unit
) {
    var name by remember { mutableStateOf(assistant?.name.orEmpty()) }
    var icon by remember { mutableStateOf(assistant?.icon?.takeIf { it in ASSISTANT_ICONS } ?: ASSISTANT_ICONS.first()) }
    var instruction by remember { mutableStateOf(assistant?.instruction.orEmpty()) }
    val preset = assistant?.presetId != null
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(if (assistant == null) R.string.ai_custom_add_assistant else R.string.ai_custom_edit_assistant)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                message?.let { BodyText(it, color = bw.ink, modifier = Modifier.padding(bottom = 8.dp)) }
                Field(stringResource(R.string.ai_custom_name)) {
                    InkTextField(name, { name = oneLine(it).take(nameMax) }, placeholder = stringResource(R.string.ai_custom_assistant_name_hint))
                    Hint("${name.length}/$nameMax")
                }
                Field(stringResource(R.string.ai_custom_icon)) {
                    ChipGroup {
                        ASSISTANT_ICONS.forEach { i ->
                            IconChoice(i, selected = i == icon) { icon = i }
                        }
                    }
                }
                if (!preset) {
                    Field(stringResource(R.string.ai_custom_instruction)) {
                        InkTextField(instruction, { instruction = it.take(instructionMax) }, placeholder = stringResource(R.string.ai_custom_assistant_hint), minLines = 3)
                        Hint("${instruction.length}/$instructionMax")
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(name, icon, instruction) }, enabled = !saving && name.isNotBlank() && (preset || instruction.isNotBlank())) {
                Text(stringResource(R.string.ai_custom_save), color = bw.ink)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.ai_custom_cancel), color = bw.ink2) } }
    )
}

@Composable
private fun IconChoice(icon: String, selected: Boolean, onClick: () -> Unit) {
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .size(40.dp)
            .background(if (selected) bw.ink else bw.panel, androidx.compose.foundation.shape.CircleShape)
    ) {
        Icon(assistantIcon(icon), contentDescription = icon, tint = if (selected) bw.paper else bw.ink2, modifier = Modifier.size(20.dp))
    }
}

/** Names are one line: the server refuses line breaks and other control characters in them. */
internal fun oneLine(text: String): String = text.map { if (it.isISOControl()) ' ' else it }.joinToString("")

private fun problemText(p: AiCustomProblem): Int = when (p) {
    AiCustomProblem.NAME_EMPTY -> R.string.ai_custom_problem_name
    AiCustomProblem.NAME_TOO_LONG -> R.string.ai_custom_problem_too_long
    AiCustomProblem.INSTRUCTION_EMPTY -> R.string.ai_custom_problem_instruction
    AiCustomProblem.INSTRUCTION_TOO_LONG -> R.string.ai_custom_problem_too_long
    AiCustomProblem.NOTES_TOO_LONG -> R.string.ai_custom_problem_too_long
    AiCustomProblem.LIST_FULL -> R.string.ai_custom_problem_full
    AiCustomProblem.BAD_ICON -> R.string.ai_custom_problem_icon
}
