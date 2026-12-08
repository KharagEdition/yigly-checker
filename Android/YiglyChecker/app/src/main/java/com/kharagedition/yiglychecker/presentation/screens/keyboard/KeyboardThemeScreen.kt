package com.kharagedition.yiglychecker.presentation.screens.keyboard

import androidx.annotation.StringRes
import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.TextButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPhoto
import com.kharagedition.yiglychecker.keyboard.ime.KeyboardPhotoStore
import com.kharagedition.yiglychecker.presentation.assistant.NoticeCard
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.bw
import kotlinx.coroutines.launch
import kotlin.math.roundToInt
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
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings

/**
 * Settings › Keyboard › Theme: a grid of small keyboards, the chosen one ringed in Blue, and the
 * chosen theme as a live keyboard at the bottom (docs/design/COLORS.md, "Keyboard themes"). The
 * light or dark set follows the app, as the keyboard does. Below the grid, "Use my photo" (Premium).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KeyboardThemeScreen(onBackClick: () -> Unit, onUpgrade: () -> Unit = {}) {
    val context = LocalContext.current
    val look = remember { KeyboardLookSettings(KeyboardEngines.store(context)) }
    // Set in Keyboard settings; the preview draws letter keys the same way.
    val borderless = remember { KeyboardSettings(KeyboardEngines.store(context)).borderlessKeys }
    var chosen by remember { mutableStateOf(look.theme) }
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val premium = remember { AppPreferences(context.applicationContext, Gson()).cachedQuota?.isPremium() == true }
    val photo = rememberPhotoState(context, look, premium)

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
            LazyVerticalGrid(
                columns = GridCells.Fixed(3),
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(16.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Text(
                        stringResource(R.string.kb_theme_follows_app),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                items(KeyboardColorTheme.entries, key = { it.raw }) { theme ->
                    ThemeTile(theme, dark, selected = theme == chosen) {
                        chosen = theme
                        look.theme = theme
                    }
                }
                item(span = { GridItemSpan(maxLineSpan) }) {
                    BwTheme { PhotoSection(photo, premium, onUpgrade) }
                }
            }
            Text(
                stringResource(R.string.kb_theme_preview),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 16.dp, top = 4.dp, bottom = 6.dp)
            )
            KeyboardThemePreview(
                chosen.tokens(dark),
                Modifier.fillMaxWidth(),
                photo = if (photo.showing) photo.bitmap else null,
                photoDim = KeyboardPhoto.dimAlpha(photo.dim, borderless),
                borderless = borderless
            )
        }
    }
}

/** "Use my photo" in the picker: the switch, the saved copy, its dimming, and what went wrong. */
private class PhotoState(
    val look: KeyboardLookSettings,
    val premium: Boolean,
    enabled: Boolean,
    dim: Int
) {
    var enabled by mutableStateOf(enabled)
    var dim by mutableIntStateOf(dim)
    var bitmap by mutableStateOf<ImageBitmap?>(null)
    var busy by mutableStateOf(false)
    var failed by mutableStateOf(false)
    var showPremiumNotice by mutableStateOf(false)
    lateinit var pick: () -> Unit
    lateinit var remove: () -> Unit

    val showing: Boolean get() = KeyboardPhoto.shows(enabled, premium, bitmap != null)
}

@Composable
private fun rememberPhotoState(context: Context, look: KeyboardLookSettings, premium: Boolean): PhotoState {
    val scope = rememberCoroutineScope()
    val state = remember { PhotoState(look, premium, look.photo, look.photoDim) }
    // The system photo picker: no storage permission, and Yigly sees only the one photo chosen.
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        state.busy = true
        state.failed = false
        scope.launch {
            val copied = KeyboardPhotoStore.importFrom(context, uri)
            state.busy = false
            if (copied) {
                state.bitmap = KeyboardPhotoStore.load(context)?.asImageBitmap()
                state.enabled = true
                look.photo = true
            } else {
                state.failed = true
            }
        }
    }
    state.pick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
    state.remove = {
        KeyboardPhotoStore.delete(context)
        state.bitmap = null
        state.enabled = false
        look.photo = false
    }
    LaunchedEffect(Unit) {
        if (KeyboardPhotoStore.exists(context)) state.bitmap = KeyboardPhotoStore.load(context)?.asImageBitmap()
    }
    return state
}

@Composable
private fun PhotoSection(photo: PhotoState, premium: Boolean, onUpgrade: () -> Unit) {
    Column(Modifier.fillMaxWidth().clip(CardShape).border(1.dp, bw.line, CardShape).padding(vertical = 4.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(stringResource(R.string.kb_photo_title), style = MaterialTheme.typography.bodyLarge, color = bw.ink)
                    if (!premium) {
                        Icon(Icons.Filled.WorkspacePremium, contentDescription = stringResource(R.string.a_premium), tint = bw.ink3, modifier = Modifier.size(16.dp))
                    }
                }
                Text(stringResource(R.string.kb_photo_desc), style = MaterialTheme.typography.bodySmall, color = bw.ink2)
            }
            Switch(
                checked = photo.showing,
                enabled = !photo.busy,
                onCheckedChange = { on ->
                    when {
                        !premium -> photo.showPremiumNotice = true
                        on && photo.bitmap == null -> photo.pick()
                        else -> { photo.enabled = on; photo.look.photo = on }
                    }
                }
            )
        }
        if (photo.busy) LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 16.dp))
        if (photo.failed) {
            Text(
                stringResource(R.string.kb_photo_failed),
                style = MaterialTheme.typography.bodySmall,
                color = bw.ink2,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
            )
        }
        if (!premium && photo.showPremiumNotice) {
            NoticeCard(
                icon = Icons.Filled.WorkspacePremium,
                title = stringResource(R.string.kb_photo_premium_title),
                body = "",
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                actionLabel = stringResource(R.string.a_upgrade),
                onAction = onUpgrade
            )
        }
        if (photo.showing) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.kb_photo_dim), style = MaterialTheme.typography.bodyMedium, color = bw.ink, modifier = Modifier.width(96.dp))
                Slider(
                    value = photo.dim.toFloat(),
                    onValueChange = { photo.dim = KeyboardPhoto.clampDim(it.roundToInt()) },
                    onValueChangeFinished = { photo.look.photoDim = photo.dim },
                    valueRange = KeyboardPhoto.MIN_DIM.toFloat()..KeyboardPhoto.MAX_DIM.toFloat(),
                    modifier = Modifier.weight(1f)
                )
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextButton(onClick = { photo.pick() }, enabled = !photo.busy) { Text(stringResource(R.string.kb_photo_change)) }
                TextButton(onClick = { photo.remove() }, enabled = !photo.busy) { Text(stringResource(R.string.kb_photo_remove)) }
            }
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
fun KeyboardThemePreview(
    tokens: KeyboardTokens,
    modifier: Modifier = Modifier,
    photo: ImageBitmap? = null,
    photoDim: Float = 0f,
    /** "Borderless keys": letter keys without a key shape, as on the keyboard. */
    borderless: Boolean = false
) {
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
        Box(Modifier.fillMaxWidth()) {
            if (photo != null) {
                Image(photo, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize())
                Box(Modifier.matchParentSize().background(Color(tokens.ground).copy(alpha = photoDim)))
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                PreviewRow(tokens, listOf("ཀ", "ཁ", "ག", "ང", "ཅ", "ཆ", "ཇ", "ཉ", "ཏ", "ཐ"), tibetan = true, borderless)
                PreviewRow(tokens, listOf("q", "w", "e", "r", "t", "y", "u", "i", "o", "p"), tibetan = false, borderless)
                Row(Modifier.fillMaxWidth().height(42.dp).padding(horizontal = 2.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    PreviewKey("123", tokens.keyFn, tokens.keyText, Modifier.weight(1.5f))
                    PreviewKey("ྐྱ", tokens.key, tokens.keyText, Modifier.weight(1f), tibetan = true)
                    PreviewKey("", tokens.key, tokens.keyText, Modifier.weight(4f))
                    PreviewKey("ཤད", tokens.pressed, tokens.keyText, Modifier.weight(1f), tibetan = true)
                    PreviewKey("⏎", tokens.accent, tokens.onAccent, Modifier.weight(1.5f))
                }
            }
        }
    }
}

@Composable
private fun PreviewRow(tokens: KeyboardTokens, letters: List<String>, tibetan: Boolean, borderless: Boolean = false) {
    Row(Modifier.fillMaxWidth().height(42.dp).padding(horizontal = 2.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        letters.forEach { PreviewKey(it, if (borderless) 0L else tokens.key, tokens.keyText, Modifier.weight(1f), tibetan) }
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
