package com.kharagedition.yiglychecker.presentation.screens.keyboard

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.keyboard.core.KeyboardColorTheme
import com.kharagedition.yiglychecker.keyboard.core.KeyboardLookSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardTokens
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardEngines

/**
 * Settings › Keyboard › Theme: a grid of small keyboards, the chosen one ringed in Blue, and the
 * chosen theme as a live keyboard at the bottom (docs/design/COLORS.md, "Keyboard themes"). The
 * light or dark set follows the app, as the keyboard does.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KeyboardThemeScreen(onBackClick: () -> Unit) {
    val context = LocalContext.current
    val look = remember { KeyboardLookSettings(KeyboardEngines.store(context)) }
    var chosen by remember { mutableStateOf(look.theme) }
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.kb_theme_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface,
                    navigationIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant
                )
            )
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            Text(
                stringResource(R.string.kb_theme_follows_app),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
            )
            LazyVerticalGrid(
                columns = GridCells.Fixed(3),
                modifier = Modifier.weight(1f).selectableGroup(),
                contentPadding = PaddingValues(16.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                items(KeyboardColorTheme.entries, key = { it.raw }) { theme ->
                    ThemeTile(theme, dark, selected = theme == chosen) {
                        chosen = theme
                        look.theme = theme
                    }
                }
            }
            Text(
                stringResource(R.string.kb_theme_preview),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 16.dp, top = 4.dp, bottom = 6.dp)
            )
            KeyboardThemePreview(chosen.tokens(dark), Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun ThemeTile(theme: KeyboardColorTheme, dark: Boolean, selected: Boolean, onClick: () -> Unit) {
    val name = stringResource(theme.labelRes)
    val ring = if (selected) MaterialTheme.colorScheme.primary else Color.Transparent
    Column(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .border(3.dp, ring, RoundedCornerShape(12.dp))
                .padding(4.dp)
        ) { MiniKeyboard(theme.tokens(dark)) }
        Text(
            name,
            style = MaterialTheme.typography.labelLarge,
            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 6.dp)
        )
    }
}

/** A keyboard in miniature: three rows of plain keys, the return key in the accent. */
@Composable
private fun MiniKeyboard(tokens: KeyboardTokens) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(Color(tokens.ground))
            .padding(5.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        repeat(3) { row ->
            Row(Modifier.fillMaxWidth().height(12.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                repeat(5) { col ->
                    val color = when {
                        row == 2 && col == 0 -> tokens.keyFn
                        row == 2 && col == 4 -> tokens.accent
                        else -> tokens.key
                    }
                    Box(Modifier.weight(1f).fillMaxSize().clip(RoundedCornerShape(2.dp)).background(Color(color)))
                }
            }
        }
    }
}

/**
 * The chosen theme on a short keyboard with Tibetan and English letters, a suggestion bar, a
 * function key and the return key: enough to judge every token at real size.
 */
@Composable
fun KeyboardThemePreview(tokens: KeyboardTokens, modifier: Modifier = Modifier) {
    Column(
        modifier
            .background(Color(tokens.ground))
            .padding(horizontal = 3.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Row(
            Modifier.fillMaxWidth().height(36.dp).background(Color(tokens.bar)),
            verticalAlignment = Alignment.CenterVertically
        ) {
            listOf("བསྒྲུབས།", "ཕྱོགས་", "keyboard").forEach { word ->
                Text(
                    word,
                    color = Color(tokens.keyText),
                    fontSize = 16.sp,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    modifier = Modifier.weight(1f)
                )
            }
            Text("⚙", color = Color(tokens.keySub), fontSize = 18.sp, modifier = Modifier.padding(horizontal = 10.dp))
        }
        PreviewRow(tokens, listOf("ཀ", "ཁ", "ག", "ང", "ཅ", "ཆ", "ཇ", "ཉ", "ཏ", "ཐ"), tibetan = true)
        PreviewRow(tokens, listOf("q", "w", "e", "r", "t", "y", "u", "i", "o", "p"), tibetan = false)
        Row(Modifier.fillMaxWidth().height(42.dp).padding(horizontal = 2.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            PreviewKey("123", tokens.keyFn, tokens.keyText, Modifier.weight(1.5f))
            PreviewKey("ྐྱ", tokens.key, tokens.keyText, Modifier.weight(1f), tibetan = true)
            PreviewKey("", tokens.key, tokens.keyText, Modifier.weight(4f))
            PreviewKey("ཤད", tokens.pressed, tokens.keyText, Modifier.weight(1f), tibetan = true)
            PreviewKey("⏎", tokens.accent, tokens.onAccent, Modifier.weight(1.5f))
        }
    }
}

@Composable
private fun PreviewRow(tokens: KeyboardTokens, letters: List<String>, tibetan: Boolean) {
    Row(Modifier.fillMaxWidth().height(42.dp).padding(horizontal = 2.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        letters.forEach { PreviewKey(it, tokens.key, tokens.keyText, Modifier.weight(1f), tibetan) }
    }
}

@Composable
private fun PreviewKey(label: String, face: Long, text: Long, modifier: Modifier, tibetan: Boolean = false) {
    Box(
        modifier.fillMaxSize().clip(RoundedCornerShape(6.dp)).background(Color(face)),
        contentAlignment = Alignment.Center
    ) {
        Text(
            label,
            color = Color(text),
            fontSize = if (tibetan) 19.sp else 17.sp,
            fontFamily = if (tibetan) FontFamily.Serif else FontFamily.Default,
            maxLines = 1
        )
    }
}

/** The theme's name in the picker and the Keyboard settings row. */
@get:StringRes
val KeyboardColorTheme.labelRes: Int
    get() = when (this) {
        KeyboardColorTheme.PAPER -> R.string.kb_theme_paper
        KeyboardColorTheme.NIGHT -> R.string.kb_theme_night
        KeyboardColorTheme.SNOW -> R.string.kb_theme_snow
        KeyboardColorTheme.SAFFRON -> R.string.kb_theme_saffron
        KeyboardColorTheme.MAROON -> R.string.kb_theme_maroon
        KeyboardColorTheme.TURQUOISE -> R.string.kb_theme_turquoise
        KeyboardColorTheme.JUNIPER -> R.string.kb_theme_juniper
    }
