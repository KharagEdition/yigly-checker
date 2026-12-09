package com.kharagedition.yiglychecker.keyboard.ime

import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp

/**
 * The size, in sp, a one-line Latin label is drawn at so it fits [availablePx]: [maxSp] when it fits,
 * else shrunk in proportion, but never under [minSp] (then it is ellipsized). [widthAtMaxPx] is the
 * label's width at [maxSp].
 */
fun fittedLatinSize(widthAtMaxPx: Float, availablePx: Float, maxSp: Float, minSp: Float): Float {
    if (widthAtMaxPx <= availablePx || widthAtMaxPx <= 0f || availablePx <= 0f) return maxSp
    return maxOf(minSp, minOf(maxSp, maxSp * availablePx / widthAtMaxPx))
}

/**
 * One size for a group of Latin labels shown side by side (the suggestion bar), so they look even:
 * the size the widest one needs ([fittedLatinSize] of each, the smallest), never under [minSp].
 * [widthsAtMaxPx] are the labels' widths at [maxSp]; [maxSp] when there are none.
 */
fun sharedLatinSize(widthsAtMaxPx: List<Float>, availablePx: Float, maxSp: Float, minSp: Float): Float =
    widthsAtMaxPx.minOfOrNull { fittedLatinSize(it, availablePx, maxSp, minSp) } ?: maxSp

/** True when [text] has Tibetan letters, marks or punctuation (U+0F00–U+0FFF). */
fun String.hasTibetanScript(): Boolean = any { it.code in 0x0F00..0x0FFF }

/**
 * One text size and one baseline shared by a group of Tibetan labels (all the keys of a page, or the
 * suggestions in the bar), so every letter is drawn the same size, with its head on the same line and
 * the same space around it, as the stock Tibetan keyboards do.
 *
 * [sizePx] is the text size; [baselineFromCentrePx] is where the baseline sits relative to the
 * vertical centre of each label's box (positive = below the centre).
 */
@Immutable
data class TibetanBand(val sizePx: Float, val baselineFromCentrePx: Float) {
    companion object {
        private const val REFERENCE_PX = 100f

        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.DEFAULT; textSize = REFERENCE_PX }

        /**
         * The band for [items] (label, width of its box) drawn in boxes [boxHeightPx] tall, by the
         * approved keyboard design (docs/keyboard design canvas, "Tibetan alignment"):
         * - every label's real outline is measured, vowel-sign keys (◌ི) included;
         * - the size is the one at which the tallest extent of any label (highest vowel sign to
         *   lowest tail or stack) takes [fill] of the box, capped at [maxSizePx];
         * - and at which every label is at most [widthFill] of its own box's width;
         * - the baseline centres that extent, so every label shares one head line.
         * Labels without Tibetan are ignored; with none, the band falls back to a typical extent.
         */
        fun of(items: List<Pair<String, Float>>, boxHeightPx: Float, maxSizePx: Float, fill: Float, widthFill: Float = 0.84f): TibetanBand {
            val bounds = Rect()
            var top = 0
            var bottom = 0
            var any = false
            var scale = maxSizePx / REFERENCE_PX
            for ((label, boxWidth) in items) {
                if (!label.hasTibetanScript()) continue
                paint.getTextBounds(label, 0, label.length, bounds)
                if (bounds.height() <= 0) continue
                if (!any) { top = bounds.top; bottom = bounds.bottom; any = true }
                top = minOf(top, bounds.top)
                bottom = maxOf(bottom, bounds.bottom)
                if (bounds.width() > 0 && boxWidth > 0) scale = minOf(scale, boxWidth * widthFill / bounds.width())
            }
            if (!any) {
                // ཀ with a vowel above and a stack below: a usual syllable's full height.
                paint.getTextBounds(TYPICAL, 0, TYPICAL.length, bounds)
                top = bounds.top
                bottom = bounds.bottom
            }
            val extent = (bottom - top).coerceAtLeast(1)
            scale = minOf(scale, boxHeightPx * fill / extent)
            val size = REFERENCE_PX * scale
            val baseline = -((top + bottom) / 2f) * scale
            return TibetanBand(size, baseline)
        }

        private const val TYPICAL = "ཀིཀྲུ"
    }
}

/**
 * A key, balloon or suggestion label that stays inside its box.
 *
 * Compose lays text out on the line height of the default (Latin) font, but Tibetan comes from the
 * system's Tibetan font and reaches far above and below that line, so centred Tibetan text hangs out
 * of the key. Tibetan labels are therefore drawn here:
 * - with a [band], at the band's shared size and baseline (keys of a page, suggestions in the bar);
 *   a label wider than [fillWidth] of its box shrinks on the same baseline;
 * - without one, at [maxSize], shrunk to fit and centred on its own outline (one-off labels such as
 *   the long-press cells and the key balloon).
 * Latin labels keep ordinary text layout, so their baselines line up as on the stock keyboard. With
 * [minSize] (the suggestion bar), a Latin label too wide for [fillWidth] of its box shrinks, down to
 * [minSize], before it is ellipsized.
 */
@Composable
fun FittedLabel(
    text: String,
    color: Color,
    maxSize: TextUnit,
    modifier: Modifier = Modifier,
    bold: Boolean = false,
    band: TibetanBand? = null,
    fillWidth: Float = 0.86f,
    fillHeight: Float = 0.8f,
    minSize: TextUnit? = null
) {
    if (!text.hasTibetanScript() && minSize != null) {
        ShrinkingLatinLabel(text, color, maxSize, minSize, modifier, bold, fillWidth)
        return
    }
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
        val canvas = drawContext.canvas.nativeCanvas
        if (band != null) {
            paint.textSize = band.sizePx
            paint.getTextBounds(text, 0, text.length, bounds)
            var baselineOffset = band.baselineFromCentrePx
            val maxWidth = size.width * fillWidth
            if (bounds.width() > maxWidth && bounds.width() > 0) {
                // Too wide (a long word in the bar): shrink around the same centre line.
                val scale = maxWidth / bounds.width()
                paint.textSize *= scale
                baselineOffset *= scale
                paint.getTextBounds(text, 0, text.length, bounds)
            }
            val x = size.width / 2f - (bounds.left + bounds.width() / 2f)
            var baseline = size.height / 2f + baselineOffset
            // A vowel sign's mark can reach past the letters' band: move it back inside the box
            // (same size, so it still matches the other keys).
            val margin = size.height * 0.08f
            val top = baseline + bounds.top
            val bottom = baseline + bounds.bottom
            if (top < margin) baseline += margin - top
            else if (bottom > size.height - margin) baseline -= bottom - (size.height - margin)
            canvas.drawText(text, x, baseline, paint)
            return@Canvas
        }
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
        canvas.drawText(text, x, y, paint)
    }
}

/** A one-line Latin label that shrinks to fit its box (down to [minSize]) before it is ellipsized. */
@Composable
private fun ShrinkingLatinLabel(
    text: String,
    color: Color,
    maxSize: TextUnit,
    minSize: TextUnit,
    modifier: Modifier,
    bold: Boolean,
    fillWidth: Float
) {
    val measurer = rememberTextMeasurer()
    val weight = if (bold) FontWeight.SemiBold else FontWeight.Normal
    BoxWithConstraints(modifier, contentAlignment = Alignment.Center) {
        val available = if (constraints.hasBoundedWidth) constraints.maxWidth * fillWidth else Float.MAX_VALUE
        val size = remember(text, bold, maxSize, minSize, available) {
            val width = measurer.measure(text, TextStyle(fontSize = maxSize, fontWeight = weight), maxLines = 1, softWrap = false).size.width
            fittedLatinSize(width.toFloat(), available, maxSize.value, minSize.value).sp
        }
        Text(
            text,
            fontSize = size,
            fontWeight = weight,
            color = color,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis
        )
    }
}
