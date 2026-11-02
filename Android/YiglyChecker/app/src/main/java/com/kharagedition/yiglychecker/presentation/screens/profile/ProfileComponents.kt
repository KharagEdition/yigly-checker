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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.kharagedition.yiglychecker.ui.theme.TibetanFontFamily
import com.kharagedition.yiglychecker.ui.theme.hasTibetan

/** The black-and-white tokens of the Profile screen (PROFILE.md, "Look"). */
@Immutable
data class ProfileColors(
    val paper: Color,
    val panel: Color,
    val ink: Color,
    val ink2: Color,
    val ink3: Color,
    val line: Color
)

val ProfileLight = ProfileColors(
    paper = Color(0xFFFAFAFA),
    panel = Color(0xFFFFFFFF),
    ink = Color(0xFF111111),
    ink2 = Color(0xFF555555),
    ink3 = Color(0xFF8A8A8A),
    line = Color(0xFFE4E4E4)
)

val ProfileDark = ProfileColors(
    paper = Color(0xFF141414),
    panel = Color(0xFF1C1C1C),
    ink = Color(0xFFF2F2F2),
    ink2 = Color(0xFFB0B0B0),
    ink3 = Color(0xFF7A7A7A),
    line = Color(0xFF2E2E2E)
)

private val LocalProfileColors = staticCompositionLocalOf { ProfileLight }

/** The current Profile tokens. */
val pc: ProfileColors @Composable get() = LocalProfileColors.current

/** Picks light or dark tokens from the app theme in use. */
@Composable
fun ProfileTheme(content: @Composable () -> Unit) {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val colors = if (dark) ProfileDark else ProfileLight
    CompositionLocalProvider(LocalProfileColors provides colors, LocalContentColor provides colors.ink) {
        content()
    }
}

val CardShape = RoundedCornerShape(14.dp)
private val ButtonShape = RoundedCornerShape(10.dp)
private val FieldShape = RoundedCornerShape(10.dp)

/** Headings are serif. */
val HeadingStyle = TextStyle(fontFamily = FontFamily.Serif, fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp)
private val LabelStyle = TextStyle(fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 18.sp)
private val BodyStyle = TextStyle(fontSize = 15.sp, lineHeight = 21.sp)
private val SmallStyle = TextStyle(fontSize = 13.sp, lineHeight = 18.sp)

/** Tibetan is set in the serif face, one step larger than Latin. */
fun textStyleFor(text: String, base: TextStyle): TextStyle =
    if (text.hasTibetan()) base.copy(fontFamily = TibetanFontFamily, fontSize = base.fontSize * 1.15f, lineHeight = base.fontSize * 2f)
    else base

/** A card with a serif title and, on the right, the save status (or a caption under the title). */
@Composable
fun SectionCard(
    title: String,
    modifier: Modifier = Modifier,
    status: String? = null,
    subtitle: String? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(pc.panel)
            .border(1.dp, pc.line, CardShape)
            .padding(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = title,
                style = HeadingStyle,
                color = pc.ink,
                modifier = Modifier
                    .weight(1f)
                    .semantics { heading() }
            )
            if (status != null) {
                Text(status, style = SmallStyle, color = pc.ink3, modifier = Modifier.padding(start = 8.dp))
            }
        }
        if (subtitle != null) {
            Text(subtitle, style = SmallStyle, color = pc.ink3, modifier = Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.height(14.dp))
        content()
    }
}

@Composable
fun FieldLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, style = LabelStyle, color = pc.ink2, modifier = modifier.padding(bottom = 6.dp))
}

@Composable
fun Hint(text: String, modifier: Modifier = Modifier) {
    Text(text, style = SmallStyle, color = pc.ink3, modifier = modifier.padding(top = 6.dp))
}

@Composable
fun BodyText(text: String, modifier: Modifier = Modifier, color: Color = pc.ink2) {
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
        .background(if (selected) pc.ink else pc.panel)
        .border(1.dp, if (selected) pc.ink else pc.line, CircleShape)
    val interaction = if (single) {
        Modifier.selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
    } else {
        Modifier.toggleable(value = selected, role = Role.Checkbox, onValueChange = { onClick() })
    }
    Box(
        modifier = base
            .then(interaction)
            .heightIn(min = 36.dp)
            .padding(horizontal = 14.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, style = textStyleFor(label, SmallStyle.copy(fontWeight = FontWeight.Medium)), color = if (selected) pc.paper else pc.ink)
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
fun InkSwitchRow(title: String, description: String?, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .toggleable(value = checked, role = Role.Switch, onValueChange = onCheckedChange)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = BodyStyle.copy(fontWeight = FontWeight.Medium), color = pc.ink)
            if (description != null) Text(description, style = SmallStyle, color = pc.ink3, modifier = Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.width(12.dp))
        Switch(
            checked = checked,
            onCheckedChange = null,
            colors = SwitchDefaults.colors(
                checkedTrackColor = pc.ink,
                checkedThumbColor = pc.paper,
                checkedBorderColor = pc.ink,
                uncheckedTrackColor = pc.line,
                uncheckedThumbColor = pc.ink3,
                uncheckedBorderColor = pc.line
            )
        )
    }
}

/** Primary: ink fill, paper text. */
@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = 44.dp),
        shape = ButtonShape,
        colors = ButtonDefaults.buttonColors(containerColor = pc.ink, contentColor = pc.paper)
    ) { Text(text, style = BodyStyle.copy(fontWeight = FontWeight.SemiBold)) }
}

/** Secondary: panel fill, line border, ink text. [strong] gives it an ink border (Delete account). */
@Composable
fun SecondaryButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, strong: Boolean = false) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.heightIn(min = 44.dp),
        shape = ButtonShape,
        border = BorderStroke(1.dp, if (strong) pc.ink else pc.line),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = pc.panel, contentColor = pc.ink)
    ) { Text(text, style = BodyStyle.copy(fontWeight = FontWeight.SemiBold)) }
}

/** The outlined plan badge: FREE, STARTER, PREMIUM. */
@Composable
fun PlanBadge(text: String) {
    Text(
        text = text,
        style = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.sp),
        color = pc.ink,
        modifier = Modifier
            .border(1.dp, pc.ink, CircleShape)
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
            .background(pc.paper)
            .border(1.dp, pc.line, CardShape)
            .padding(16.dp)
    ) {
        Text(value, style = HeadingStyle.copy(fontSize = 24.sp, lineHeight = 30.sp), color = pc.ink)
        Text(label, style = SmallStyle, color = pc.ink2)
        if (fractionLeft != null) {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp)
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(CircleShape)
                    .background(pc.line)
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(fractionLeft.coerceIn(0f, 1f))
                        .height(6.dp)
                        .clip(CircleShape)
                        .background(pc.ink)
                )
            }
        }
        if (caption != null) Text(caption, style = SmallStyle, color = pc.ink3, modifier = Modifier.padding(top = 8.dp))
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
                modifier = Modifier.background(pc.panel)
            ) {
                options.forEach { (value, text) ->
                    DropdownMenuItem(
                        text = { Text(text, style = textStyleFor(text, BodyStyle), color = pc.ink) },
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
            .background(pc.panel)
            .border(1.dp, pc.line, FieldShape)
            .clickable(role = Role.DropdownList, onClick = onClick)
            .semantics { this.contentDescription = contentDescription }
            .heightIn(min = 48.dp)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = text,
            style = textStyleFor(text, BodyStyle),
            color = if (isPlaceholder) pc.ink3 else pc.ink,
            modifier = Modifier.weight(1f)
        )
        Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, tint = pc.ink2)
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
                    .background(pc.panel)
                    .border(1.dp, pc.line, CardShape)
                    .padding(16.dp)
            ) {
                Text(label, style = HeadingStyle, color = pc.ink, modifier = Modifier.padding(bottom = 10.dp))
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
                            color = pc.ink,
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
        textStyle = textStyleFor(value, BodyStyle).copy(color = pc.ink),
        placeholder = placeholder?.let { { Text(it, style = BodyStyle, color = pc.ink3) } },
        minLines = minLines,
        singleLine = minLines == 1,
        shape = FieldShape,
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = pc.ink,
            unfocusedBorderColor = pc.line,
            focusedContainerColor = pc.panel,
            unfocusedContainerColor = pc.panel,
            cursorColor = pc.ink,
            focusedTextColor = pc.ink,
            unfocusedTextColor = pc.ink
        )
    )
}
