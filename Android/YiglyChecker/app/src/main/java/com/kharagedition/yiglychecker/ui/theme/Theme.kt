package com.kharagedition.yiglychecker.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/**
 * Yigly Checker palette. One blue accent (the same blue as the website), plain neutral grounds,
 * and a calm light and dark version. Values match the approved mobile design.
 */
object YiglyPalette {
    // Light
    val LightBackground = Color(0xFFFFFFFF)
    val LightSurface = Color(0xFFF5F6F8)
    val LightCard = Color(0xFFFFFFFF)
    val LightInk = Color(0xFF17191C)
    val LightMute = Color(0xFF5F6368)
    val LightLine = Color(0xFFE6E8EB)
    val LightAccent = Color(0xFF1155CC)
    val LightAccentSubtle = Color(0xFFE8F0FE)
    val LightOnAccent = Color(0xFFFFFFFF)
    val LightError = Color(0xFFC5221F)
    val LightErrorSubtle = Color(0xFFFCE8E6)
    val LightSuccess = Color(0xFF1E8E3E)
    val LightSuccessSubtle = Color(0xFFE6F4EA)
    val LightWarning = Color(0xFFE37400)
    val LightInsert = Color(0xFFCEEAD6)

    // Dark
    val DarkBackground = Color(0xFF121316)
    val DarkSurface = Color(0xFF1C1D21)
    val DarkCard = Color(0xFF2B2D33)
    val DarkInk = Color(0xFFECEDEF)
    val DarkMute = Color(0xFFA3A7AE)
    val DarkLine = Color(0xFF454951)
    val DarkAccent = Color(0xFF8AB4F8)
    val DarkAccentSubtle = Color(0xFF1A2A44)
    val DarkOnAccent = Color(0xFF0B1D36)
    val DarkError = Color(0xFFF28B82)
    val DarkErrorSubtle = Color(0xFF3A2321)
    val DarkSuccess = Color(0xFF81C995)
    val DarkSuccessSubtle = Color(0xFF1E3A28)
    val DarkWarning = Color(0xFFFDD663)
    val DarkInsert = Color(0xFF1E4D3A)
}

/** Colors Material3 has no slot for: success, warning, and the highlight behind an inserted fix. */
@Immutable
data class ExtraColors(
    val success: Color,
    val successContainer: Color,
    val warning: Color,
    val insert: Color,
    /** Floating pill and cards; a touch lighter than `surface` in dark mode. */
    val card: Color,
    /** The assistant bottom sheet. */
    val sheet: Color
)

private val LightExtra = ExtraColors(
    success = YiglyPalette.LightSuccess,
    successContainer = YiglyPalette.LightSuccessSubtle,
    warning = YiglyPalette.LightWarning,
    insert = YiglyPalette.LightInsert,
    card = YiglyPalette.LightCard,
    sheet = Color(0xFFFFFFFF)
)

private val DarkExtra = ExtraColors(
    success = YiglyPalette.DarkSuccess,
    successContainer = YiglyPalette.DarkSuccessSubtle,
    warning = YiglyPalette.DarkWarning,
    insert = YiglyPalette.DarkInsert,
    card = YiglyPalette.DarkCard,
    sheet = Color(0xFF1B1C20)
)

private val LocalExtraColors = staticCompositionLocalOf { LightExtra }

/** `MaterialTheme.extra.success`, `MaterialTheme.extra.warning`, … */
val MaterialTheme.extra: ExtraColors
    @Composable
    @ReadOnlyComposable
    get() = LocalExtraColors.current

private val LightColorScheme: ColorScheme = lightColorScheme(
    primary = YiglyPalette.LightAccent,
    onPrimary = YiglyPalette.LightOnAccent,
    primaryContainer = YiglyPalette.LightAccentSubtle,
    onPrimaryContainer = Color(0xFF0D47A1),

    secondary = YiglyPalette.LightMute,
    onSecondary = Color.White,
    secondaryContainer = YiglyPalette.LightSurface,
    onSecondaryContainer = YiglyPalette.LightInk,

    tertiary = YiglyPalette.LightWarning,
    onTertiary = Color.White,

    background = YiglyPalette.LightBackground,
    onBackground = YiglyPalette.LightInk,
    surface = YiglyPalette.LightBackground,
    onSurface = YiglyPalette.LightInk,
    surfaceVariant = YiglyPalette.LightSurface,
    onSurfaceVariant = YiglyPalette.LightMute,
    surfaceContainerLowest = YiglyPalette.LightBackground,
    surfaceContainerLow = YiglyPalette.LightSurface,
    surfaceContainer = YiglyPalette.LightSurface,
    surfaceContainerHigh = YiglyPalette.LightSurface,
    surfaceContainerHighest = YiglyPalette.LightSurface,

    outline = YiglyPalette.LightLine,
    outlineVariant = YiglyPalette.LightLine,

    error = YiglyPalette.LightError,
    onError = Color.White,
    errorContainer = YiglyPalette.LightErrorSubtle,
    onErrorContainer = YiglyPalette.LightError
)

private val DarkColorScheme: ColorScheme = darkColorScheme(
    primary = YiglyPalette.DarkAccent,
    onPrimary = YiglyPalette.DarkOnAccent,
    primaryContainer = YiglyPalette.DarkAccentSubtle,
    onPrimaryContainer = YiglyPalette.DarkAccent,

    secondary = YiglyPalette.DarkMute,
    onSecondary = YiglyPalette.DarkBackground,
    secondaryContainer = YiglyPalette.DarkCard,
    onSecondaryContainer = YiglyPalette.DarkInk,

    tertiary = YiglyPalette.DarkWarning,
    onTertiary = YiglyPalette.DarkBackground,

    background = YiglyPalette.DarkBackground,
    onBackground = YiglyPalette.DarkInk,
    surface = YiglyPalette.DarkBackground,
    onSurface = YiglyPalette.DarkInk,
    surfaceVariant = YiglyPalette.DarkCard,
    onSurfaceVariant = YiglyPalette.DarkMute,
    surfaceContainerLowest = YiglyPalette.DarkBackground,
    surfaceContainerLow = YiglyPalette.DarkSurface,
    surfaceContainer = YiglyPalette.DarkSurface,
    surfaceContainerHigh = YiglyPalette.DarkCard,
    surfaceContainerHighest = YiglyPalette.DarkCard,

    outline = YiglyPalette.DarkLine,
    outlineVariant = YiglyPalette.DarkLine,

    error = YiglyPalette.DarkError,
    onError = YiglyPalette.DarkBackground,
    errorContainer = YiglyPalette.DarkErrorSubtle,
    onErrorContainer = YiglyPalette.DarkError
)

/** Light or dark, from the user's choice in Settings (System follows the device). */
@Composable
fun isDarkFor(mode: com.kharagedition.yiglychecker.data.local.ThemeMode): Boolean = when (mode) {
    com.kharagedition.yiglychecker.data.local.ThemeMode.SYSTEM -> isSystemInDarkTheme()
    com.kharagedition.yiglychecker.data.local.ThemeMode.LIGHT -> false
    com.kharagedition.yiglychecker.data.local.ThemeMode.DARK -> true
}

@Composable
fun YiglyTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    val extra = if (darkTheme) DarkExtra else LightExtra

    CompositionLocalProvider(LocalExtraColors provides extra) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = Typography,
            shapes = YiglyShapes
        ) {
            // Text without an explicit colour (the overlay has no Scaffold or themed Surface above it) would
            // otherwise default to black, which disappears on the dark sheet.
            CompositionLocalProvider(LocalContentColor provides colorScheme.onBackground, content = content)
        }
    }
}
