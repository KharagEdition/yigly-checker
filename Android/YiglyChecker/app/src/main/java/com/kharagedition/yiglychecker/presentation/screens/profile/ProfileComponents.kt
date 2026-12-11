package com.kharagedition.yiglychecker.presentation.screens.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.kharagedition.yiglychecker.presentation.components.BetaBadge
import com.kharagedition.yiglychecker.presentation.components.betaDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor

private val FieldShape = RoundedCornerShape(10.dp)

/** Headings are serif. */
val HeadingStyle = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp)
private val LabelStyle = TextStyle(fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 18.sp)
private val BodyStyle = TextStyle(fontSize = 15.sp, lineHeight = 21.sp)
private val SmallStyle = TextStyle(fontSize = 13.sp, lineHeight = 18.sp)

/** A card with a serif title and, on the right, the save status (or a caption under the title). */
/** False on a Settings page, whose top bar already shows the section's title. */
val LocalSectionTitleShown = androidx.compose.runtime.staticCompositionLocalOf { true }

@Composable
fun SectionCard(
    title: String,
    modifier: Modifier = Modifier,
    status: String? = null,
    subtitle: String? = null,
    beta: Boolean = false,
    content: @Composable ColumnScope.() -> Unit
) {
    // A beta feature: "My tones, beta" for TalkBack and a Beta pill after the title.
    val spoken = if (beta) betaDescription(title) else null
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp)
    ) {
        if (LocalSectionTitleShown.current) Row(verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier
                    .weight(1f)
                    .semantics(mergeDescendants = true) {
                        heading()
                        if (spoken != null) contentDescription = spoken
                    },
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(text = title, style = HeadingStyle, color = bw.ink, modifier = Modifier.weight(1f, fill = false))
                if (beta) BetaBadge(color = bw.ink3, modifier = Modifier.padding(start = 8.dp))
            }
            if (status != null) {
                Text(status, style = SmallStyle, color = bw.ink3, modifier = Modifier.padding(start = 8.dp))
            }
        }
        else if (status != null) Text(status, style = SmallStyle, color = bw.ink3, modifier = Modifier.align(Alignment.End))
        if (subtitle != null) {
            Text(subtitle, style = SmallStyle, color = bw.ink3, modifier = Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.height(14.dp))
        content()
    }
}

@Composable
fun FieldLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, style = LabelStyle, color = bw.ink2, modifier = modifier.padding(bottom = 6.dp))
}

@Composable
fun Hint(text: String, modifier: Modifier = Modifier) {
    Text(text, style = SmallStyle, color = bw.ink3, modifier = modifier.padding(top = 6.dp))
}

@Composable
fun BodyText(text: String, modifier: Modifier = Modifier, color: Color = bw.ink2) {
    Text(text, style = textStyleFor(text, BodyStyle), color = color, modifier = modifier)
}

/** A label above a control, with space below. */
@Composable
fun Field(label: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().padding(bottom = 16.dp)) {
        FieldLabel(label)
        content()
    }
}

/** A fully rounded chip. [single]: one of a group (radio); otherwise a checkbox. */
@Composable
fun InkChip(label: String, selected: Boolean, single: Boolean, onClick: () -> Unit) {
    val base = Modifier
        .clip(CircleShape)
        .background(if (selected) bw.ink else bw.panel)
        .border(1.dp, if (selected) bw.ink else bw.line, CircleShape)
    val interaction = if (single) {
        Modifier.selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
    } else {
        Modifier.toggleable(value = selected, role = Role.Checkbox, onValueChange = { onClick() })
    }
    Box(
        modifier = base
            .then(interaction)
            // One height for every chip: Tibetan labels get the Tibetan face but not its tall line.
            .height(36.dp)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center
    ) {
        val style = textStyleFor(label, SmallStyle.copy(fontWeight = FontWeight.Medium))
        Text(label, style = style.copy(lineHeight = style.fontSize * 1.2f), color = if (selected) bw.paper else bw.ink, maxLines = 1)
    }
}

@Composable
fun ChipGroup(content: @Composable () -> Unit) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) { content() }
}

/** A row that is one switch: the whole row toggles, and it is announced as a switch. */
@Composable
fun InkSwitchRow(
    title: String,
    description: String?,
    checked: Boolean,
    enabled: Boolean = true,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onCheckedChange)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = BodyStyle.copy(fontWeight = FontWeight.Medium), color = bw.ink)
            if (description != null) Text(description, style = SmallStyle, color = bw.ink3, modifier = Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.width(12.dp))
        Switch(
            checked = checked,
            onCheckedChange = null,
            enabled = enabled,
            colors = SwitchDefaults.colors(
                // Switches that are on are blue (docs/design/COLORS.md).
                checkedTrackColor = MaterialTheme.colorScheme.primary,
                checkedThumbColor = MaterialTheme.colorScheme.onPrimary,
                checkedBorderColor = MaterialTheme.colorScheme.primary,
                uncheckedTrackColor = bw.line,
                uncheckedThumbColor = bw.ink3,
                uncheckedBorderColor = bw.line
            )
        )
    }
}

/** The outlined plan badge: FREE, STARTER, PREMIUM. */
@Composable
fun PlanBadge(text: String) {
    Text(
        text = text,
        style = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.sp),
        color = bw.ink,
        modifier = Modifier
            .border(1.dp, bw.ink, CircleShape)
            .padding(horizontal = 10.dp, vertical = 3.dp)
    )
}

/** One stat: big number, what it is, a bar of what is left, and a caption. */
@Composable
fun StatCard(value: String, label: String, fractionLeft: Float?, caption: String?, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.paper)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp)
    ) {
        Text(value, style = HeadingStyle.copy(fontSize = 24.sp, lineHeight = 30.sp), color = bw.ink)
        Text(label, style = SmallStyle, color = bw.ink2)
        if (fractionLeft != null) {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp)
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(bw.line)
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(fractionLeft.coerceIn(0f, 1f))
                        .height(6.dp)
                        .clip(CircleShape)
                        .background(bw.ink)
                )
            }
        }
        if (caption != null) Text(caption, style = SmallStyle, color = bw.ink3, modifier = Modifier.padding(top = 8.dp))
    }
}

/** The new plans' meter: one line of what is left and a bar filled to [fractionUsed]. */
@Composable
fun MeterCard(text: String, fractionUsed: Float, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.paper)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp)
    ) {
        Text(text, style = BodyStyle, color = bw.ink)
        Box(
            modifier = Modifier
                .padding(top = 10.dp)
                .fillMaxWidth()
                .height(6.dp)
                .clip(CircleShape)
                .background(bw.line)
        ) {
            Box(
                Modifier
                    .fillMaxWidth(fractionUsed.coerceIn(0f, 1f))
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(bw.ink)
            )
        }
    }
}

/** An outlined box that shows the chosen option and opens a menu. */
@Composable
fun SelectField(
    label: String,
    selectedLabel: String?,
    placeholder: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit
) {
    var open by remember { mutableStateOf(false) }
    Field(label) {
        Box {
            SelectBox(selectedLabel ?: placeholder, isPlaceholder = selectedLabel == null, contentDescription = "$label: ${selectedLabel ?: placeholder}") { open = true }
            DropdownMenu(
                expanded = open,
                onDismissRequest = { open = false },
                modifier = Modifier.background(bw.panel)
            ) {
                options.forEach { (value, text) ->
                    DropdownMenuItem(
                        text = { Text(text, style = textStyleFor(text, BodyStyle), color = bw.ink) },
                        onClick = {
                            open = false
                            onSelect(value)
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun SelectBox(text: String, isPlaceholder: Boolean, contentDescription: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(FieldShape)
            .background(bw.panel)
            .border(1.dp, bw.line, FieldShape)
            .clickable(role = Role.DropdownList, onClick = onClick)
            .semantics { this.contentDescription = contentDescription }
            .heightIn(min = 48.dp)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = text,
            style = textStyleFor(text, BodyStyle),
            color = if (isPlaceholder) bw.ink3 else bw.ink,
            modifier = Modifier.weight(1f)
        )
        Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, tint = bw.ink2)
    }
}

/** A select whose options are searched in a dialog (the long country list). */
@Composable
fun SearchableSelectField(
    label: String,
    selectedLabel: String?,
    placeholder: String,
    searchHint: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit
) {
    var open by remember { mutableStateOf(false) }
    Field(label) {
        SelectBox(selectedLabel ?: placeholder, isPlaceholder = selectedLabel == null, contentDescription = "$label: ${selectedLabel ?: placeholder}") { open = true }
    }
    if (open) {
        var query by remember { mutableStateOf("") }
        Dialog(onDismissRequest = { open = false }) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .heightIn(max = 520.dp)
                    .clip(CardShape)
                    .background(bw.panel)
                    .border(1.dp, bw.line, CardShape)
                    .padding(16.dp)
            ) {
                Text(label, style = HeadingStyle, color = bw.ink, modifier = Modifier.padding(bottom = 10.dp))
                InkTextField(value = query, onValueChange = { query = it }, placeholder = searchHint)
                val shown = remember(query, options) {
                    val q = query.trim()
                    if (q.isEmpty()) options else options.filter { (value, text) -> text.contains(q, ignoreCase = true) || value.equals(q, ignoreCase = true) }
                }
                LazyColumn(Modifier.padding(top = 8.dp)) {
                    items(shown, key = { it.first }) { (value, text) ->
                        Text(
                            text = text,
                            style = BodyStyle,
                            color = bw.ink,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    open = false
                                    onSelect(value)
                                }
                                .padding(vertical = 12.dp, horizontal = 4.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun InkTextField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String? = null,
    minLines: Int = 1,
    modifier: Modifier = Modifier,
    label: String? = null
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier
            .fillMaxWidth()
            .then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier),
        textStyle = textStyleFor(value, BodyStyle).copy(color = bw.ink),
        placeholder = placeholder?.let { { Text(it, style = BodyStyle, color = bw.ink3) } },
        minLines = minLines,
        singleLine = minLines == 1,
        shape = FieldShape,
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = bw.ink,
            unfocusedBorderColor = bw.line,
            focusedContainerColor = bw.panel,
            unfocusedContainerColor = bw.panel,
            cursorColor = bw.ink,
            focusedTextColor = bw.ink,
            unfocusedTextColor = bw.ink
        )
    )
}
