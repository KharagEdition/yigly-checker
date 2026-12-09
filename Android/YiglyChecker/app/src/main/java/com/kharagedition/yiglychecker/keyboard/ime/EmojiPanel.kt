package com.kharagedition.yiglychecker.keyboard.ime

import android.graphics.Paint
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.keyboard.core.EmojiSkinTone
import androidx.compose.ui.res.stringResource
import androidx.compose.foundation.background
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Emoji, grouped as on the other keyboards, built from Unicode code point blocks. Only emoji this
 * phone's font can draw are listed (older Android versions lack the newest ones).
 */
object EmojiCatalog {
    class Category(val id: String, val icon: String, val emoji: List<String>)

    private fun range(from: Int, to: Int): List<String> = (from..to).map { String(Character.toChars(it)) }
    private fun of(vararg cps: Int): List<String> = cps.map { String(Character.toChars(it)) }

    private val paint = Paint()

    /** Categories with the emoji the device can show. Built once per process. */
    val categories: List<Category> by lazy {
        fun shown(list: List<String>) = list.filter { paint.hasGlyph(it) }
        listOf(
            Category("smileys", "😀", shown(range(0x1F600, 0x1F64F) + range(0x1F910, 0x1F92F) + range(0x1F970, 0x1F97A) + range(0x1FAE0, 0x1FAE8))),
            Category("people", "👍", shown(range(0x1F446, 0x1F450) + of(0x270C, 0x270B, 0x261D, 0x270A) + range(0x1F466, 0x1F487) + range(0x1F4AA, 0x1F4AA) + range(0x1F9D0, 0x1F9DF) + range(0x1F64B, 0x1F64F))),
            Category("hearts", "❤️", shown(listOf("❤️") + range(0x1F493, 0x1F49F) + of(0x1F5A4, 0x1F90D, 0x1F90E, 0x1FA75, 0x1FA76, 0x1FA77) + range(0x1F48B, 0x1F48C))),
            Category("animals", "🐶", shown(range(0x1F400, 0x1F43F) + range(0x1F980, 0x1F9AE) + range(0x1F331, 0x1F344) + range(0x1F338, 0x1F33F))),
            Category("food", "🍎", shown(range(0x1F345, 0x1F37F) + range(0x1F950, 0x1F96F) + range(0x1F9C0, 0x1F9CB))),
            Category("activity", "⚽", shown(of(0x26BD, 0x26BE, 0x26F3) + range(0x1F3C0, 0x1F3D3) + range(0x1F380, 0x1F393) + range(0x1F3A0, 0x1F3BF))),
            Category("travel", "🚗", shown(range(0x1F680, 0x1F6C5) + range(0x1F3D4, 0x1F3F0) + range(0x1F30D, 0x1F320))),
            Category("objects", "💡", shown(range(0x1F4A1, 0x1F4FF) + range(0x1F50A, 0x1F53D) + range(0x1F550, 0x1F567))),
            Category("symbols", "☸️", shown(of(0x2638, 0x262F, 0x1F549, 0x1F64F, 0x2705, 0x274C, 0x2753, 0x2757, 0x2B50, 0x1F31F, 0x2728, 0x1F525, 0x1F4AF, 0x267B, 0x2714, 0x2795, 0x2796, 0x27A1, 0x1F197, 0x1F195, 0x1F199)))
        ).filter { it.emoji.isNotEmpty() }
    }
}

/**
 * The emoji page that replaces the keys (🙂 in the bar): Recent and the categories as tabs, a
 * scrolling grid, and a bottom row with the way back to the letters and backspace. Hand and person
 * emoji show in the remembered [skinTone]; long-press one for a strip of the six tones.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun EmojiPanel(
    recent: List<String>,
    skinTone: EmojiSkinTone,
    colors: KeyboardColors,
    onEmoji: (String) -> Unit,
    onSkinTone: (String, EmojiSkinTone) -> Unit,
    onBackspace: () -> Unit,
    onLetters: () -> Unit,
    lettersLabel: String
) {
    val categories = remember { EmojiCatalog.categories }
    var selected by remember { mutableStateOf(if (recent.isEmpty()) categories.first().id else RECENT) }
    /** The emoji whose tone strip is open, if any. */
    var choosingToneFor by remember { mutableStateOf<String?>(null) }
    // Recents keep the tone they were typed in; the categories follow the remembered tone.
    val list = if (selected == RECENT) recent
        else categories.firstOrNull { it.id == selected }?.emoji?.map { EmojiSkinTone.apply(it, skinTone) } ?: emptyList()
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().height(40.dp).horizontalScroll(rememberScrollState()).padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Tab("🕘", selected == RECENT, colors) { selected = RECENT; choosingToneFor = null }
            for (c in categories) Tab(c.icon, selected == c.id, colors) { selected = c.id; choosingToneFor = null }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (list.isEmpty()) {
                Text(stringResource(R.string.kb_emoji_recent_empty), color = colors.secondary, fontSize = 13.sp, modifier = Modifier.align(Alignment.Center))
            } else {
                LazyVerticalGrid(columns = GridCells.Fixed(8), modifier = Modifier.fillMaxSize().padding(horizontal = 4.dp)) {
                    items(list, key = { it }) { emoji ->
                        val takesTone = EmojiSkinTone.takesTone(emoji)
                        Box(
                            Modifier.aspectRatio(1f).clip(RoundedCornerShape(8.dp)).combinedClickable(
                                onClick = { choosingToneFor = null; onEmoji(emoji) },
                                onLongClick = if (takesTone) ({ choosingToneFor = emoji }) else null
                            ),
                            contentAlignment = Alignment.Center
                        ) { Text(emoji, fontSize = 26.sp) }
                    }
                }
            }
            choosingToneFor?.let { emoji ->
                SkinToneStrip(emoji, skinTone, colors, Modifier.align(Alignment.TopCenter)) { tone ->
                    choosingToneFor = null
                    onSkinTone(emoji, tone)
                }
            }
        }
        val deleteLabel = stringResource(R.string.kb_cd_delete)
        Row(Modifier.fillMaxWidth().height(46.dp).padding(horizontal = 6.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(
                Modifier.weight(1.5f).fillMaxSize().clip(RoundedCornerShape(6.dp)).background(colors.functionKey).clickable(onClick = onLetters),
                contentAlignment = Alignment.Center
            ) { FittedLabel(lettersLabel, color = colors.keyText, maxSize = 15.sp, fillHeight = 0.55f) }
            Box(Modifier.weight(6f))
            Box(
                Modifier.weight(1.5f).fillMaxSize().clip(RoundedCornerShape(6.dp)).background(colors.functionKey)
                    .clickable(onClick = onBackspace).semantics { contentDescription = deleteLabel },
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Filled.Backspace, contentDescription = null, tint = colors.keyText, modifier = Modifier.size(20.dp)) }
        }
    }
}

private const val RECENT = "recent"

/** The six tones of [emoji] in a row over the grid; the remembered one is highlighted. */
@Composable
private fun SkinToneStrip(emoji: String, current: EmojiSkinTone, colors: KeyboardColors, modifier: Modifier, onPick: (EmojiSkinTone) -> Unit) {
    val title = stringResource(R.string.kb_emoji_skin_tone)
    Row(
        modifier.padding(top = 6.dp).clip(RoundedCornerShape(10.dp)).background(colors.keyPopup)
            .padding(4.dp).semantics { contentDescription = title },
        horizontalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        for (tone in EmojiSkinTone.entries) {
            Box(
                Modifier.size(44.dp).clip(RoundedCornerShape(8.dp))
                    .background(if (tone == current) colors.characterKey else Color.Transparent)
                    .clickable { onPick(tone) },
                contentAlignment = Alignment.Center
            ) { Text(EmojiSkinTone.apply(emoji, tone), fontSize = 26.sp) }
        }
    }
}

@Composable
private fun Tab(icon: String, selected: Boolean, colors: KeyboardColors, onClick: () -> Unit) {
    Box(
        Modifier.size(36.dp).clip(RoundedCornerShape(8.dp))
            .background(if (selected) colors.characterKey else Color.Transparent)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) { Text(icon, fontSize = 20.sp) }
}
