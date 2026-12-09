package com.kharagedition.yiglychecker.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * The black-and-white tokens (docs/design/PROFILE.md, "Look"), shared by the Settings screen and the
 * assistant sheet (docs/design/ASSISTANT.md). Same neutrals as [YiglyPalette]: one palette for the
 * whole app (docs/design/COLORS.md).
 */
@Immutable
data class BwColors(
    val paper: Color,
    val panel: Color,
    val ink: Color,
    val ink2: Color,
    val ink3: Color,
    val line: Color
)

val BwLight = BwColors(
    paper = Color(0xFFF6F7F9),
    panel = Color(0xFFFFFFFF),
    ink = Color(0xFF111418),
    ink2 = Color(0xFF5F6670),
    ink3 = Color(0xFF8A9099),
    line = Color(0xFFE3E6EA)
)

val BwDark = BwColors(
    paper = Color(0xFF0E1013),
    panel = Color(0xFF17191D),
    ink = Color(0xFFECEEF1),
    ink2 = Color(0xFF9AA1AB),
    ink3 = Color(0xFF6E757F),
    line = Color(0xFF2C3036)
)

private val LocalBwColors = staticCompositionLocalOf { BwLight }

/** The current black-and-white tokens. */
val bw: BwColors @Composable get() = LocalBwColors.current

/** Picks light or dark tokens from the app theme in use. */
@Composable
fun BwTheme(content: @Composable () -> Unit) {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val colors = if (dark) BwDark else BwLight
    CompositionLocalProvider(LocalBwColors provides colors, LocalContentColor provides colors.ink) {
        content()
    }
}

/** Cards: 14 dp corners. */
val CardShape = RoundedCornerShape(14.dp)

/** Buttons, tiles and result cards: 10 dp corners. */
val BwSmallShape = RoundedCornerShape(10.dp)

private val ButtonTextStyle = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)

/** Tibetan is set in the serif face, one step larger than Latin. */
fun textStyleFor(text: String, base: TextStyle): TextStyle =
    if (text.hasTibetan()) base.copy(fontFamily = TibetanFontFamily, fontSize = base.fontSize * 1.15f, lineHeight = base.fontSize * 2f)
    else base

/** Primary: ink fill, paper text. */
@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    contentPadding: PaddingValues = ButtonDefaults.ContentPadding
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 44.dp),
        shape = BwSmallShape,
        contentPadding = contentPadding,
        colors = ButtonDefaults.buttonColors(
            containerColor = bw.ink,
            contentColor = bw.paper,
            disabledContainerColor = bw.line,
            disabledContentColor = bw.ink3
        )
    ) { Text(text, style = ButtonTextStyle, maxLines = 1) }
}

/** Secondary: panel fill, line border, ink text. [strong] gives it an ink border (Delete account). */
@Composable
fun SecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    strong: Boolean = false,
    enabled: Boolean = true,
    contentPadding: PaddingValues = ButtonDefaults.ContentPadding
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 44.dp),
        shape = BwSmallShape,
        contentPadding = contentPadding,
        border = BorderStroke(1.dp, if (strong) bw.ink else bw.line),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = bw.panel,
            contentColor = bw.ink,
            disabledContainerColor = bw.panel,
            disabledContentColor = bw.ink3
        )
    ) { Text(text, style = ButtonTextStyle, maxLines = 1) }
}
