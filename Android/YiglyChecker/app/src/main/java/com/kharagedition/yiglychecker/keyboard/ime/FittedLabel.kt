package com.kharagedition.yiglychecker.keyboard.ime

import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit

/** True when [text] has Tibetan letters, marks or punctuation (U+0F00–U+0FFF). */
fun String.hasTibetanScript(): Boolean = any { it.code in 0x0F00..0x0FFF }

/**
 * A key, balloon or suggestion label that always stays inside its box.
 *
 * Compose lays text out on the line height of the default (Latin) font. Tibetan comes from the
 * system's Tibetan font, whose letters reach far below that line (the tails of ཀ ཏ ད ཉ ཤ, subjoined
 * stacks, vowel signs above), so a centred Tibetan label hangs out of the key. For Tibetan this draws
 * the text itself: it measures the glyphs' real outline, shrinks the size when the outline is bigger
 * than [fillWidth] × [fillHeight] of the box, and centres the outline. Latin labels keep ordinary
 * text layout, so their baselines line up as on the stock keyboard.
 */
@Composable
fun FittedLabel(
    text: String,
    color: Color,
    maxSize: TextUnit,
    modifier: Modifier = Modifier,
    bold: Boolean = false,
    fillWidth: Float = 0.86f,
    fillHeight: Float = 0.8f
) {
    if (!text.hasTibetanScript()) {
        Text(
            text,
            modifier = modifier,
            fontSize = maxSize,
            fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal,
            color = color,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis
        )
        return
    }
    val paint = remember(bold) {
        Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        }
    }
    val bounds = remember { Rect() }
    Canvas(modifier.fillMaxSize().semantics { contentDescription = text }) {
        if (text.isEmpty() || size.width <= 0f || size.height <= 0f) return@Canvas
        paint.color = color.toArgb()
        paint.textSize = maxSize.toPx()
        paint.getTextBounds(text, 0, text.length, bounds)
        if (bounds.width() <= 0 || bounds.height() <= 0) return@Canvas
        val scale = minOf(1f, size.width * fillWidth / bounds.width(), size.height * fillHeight / bounds.height())
        if (scale < 1f) {
            paint.textSize *= scale
            paint.getTextBounds(text, 0, text.length, bounds)
        }
        // Centre the glyphs' outline, not the line box.
        val x = size.width / 2f - (bounds.left + bounds.width() / 2f)
        val y = size.height / 2f - (bounds.top + bounds.height() / 2f)
        drawContext.canvas.nativeCanvas.drawText(text, x, y, paint)
    }
}
