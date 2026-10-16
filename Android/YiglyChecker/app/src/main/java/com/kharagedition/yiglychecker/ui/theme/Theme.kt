package com.kharagedition.yiglychecker.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Brand Colors - Change these to adjust the entire app's color scheme
object BrandColors {
    // Primary brand color (Grammarly-inspired green, but adjustable)
    val Primary = Color(0xFF00A86B)
    val PrimaryVariant = Color(0xFF008C5A)
    val PrimaryLight = Color(0xFF33B882)

    // Neutral colors for professional look
    val Neutral900 = Color(0xFF0F0F0F)
    val Neutral800 = Color(0xFF1A1A1A)
    val Neutral700 = Color(0xFF2E2E2E)
    val Neutral600 = Color(0xFF3D3D3D)
    val Neutral500 = Color(0xFF6B6B6B)
    val Neutral400 = Color(0xFF9E9E9E)
    val Neutral300 = Color(0xFFC4C4C4)
    val Neutral200 = Color(0xFFE0E0E0)
    val Neutral100 = Color(0xFFF5F5F5)
    val Neutral50 = Color(0xFFFAFAFA)

    // Semantic colors
    val Error = Color(0xFFDC2626)
    val ErrorLight = Color(0xFFFEE2E2)
    val Success = Color(0xFF16A34A)
    val Warning = Color(0xFFF59E0B)
}

private val LightColorScheme = lightColorScheme(
    // Primary colors
    primary = BrandColors.Primary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE6F7F0),
    onPrimaryContainer = BrandColors.PrimaryVariant,

    // Secondary colors (subtle, professional)
    secondary = BrandColors.Neutral700,
    onSecondary = Color.White,
    secondaryContainer = BrandColors.Neutral100,
    onSecondaryContainer = BrandColors.Neutral900,

    // Tertiary
    tertiary = BrandColors.Neutral600,
    onTertiary = Color.White,

    // Background & Surface
    background = Color.White,
    onBackground = BrandColors.Neutral900,
    surface = Color.White,
    onSurface = BrandColors.Neutral900,
    surfaceVariant = BrandColors.Neutral50,
    onSurfaceVariant = BrandColors.Neutral700,

    // Outline & borders
    outline = BrandColors.Neutral200,
    outlineVariant = BrandColors.Neutral100,

    // Error
    error = BrandColors.Error,
    onError = Color.White,
    errorContainer = BrandColors.ErrorLight,
    onErrorContainer = BrandColors.Error,
)

private val DarkColorScheme = darkColorScheme(
    // Primary colors
    primary = BrandColors.Primary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF004D32),
    onPrimaryContainer = BrandColors.PrimaryLight,

    // Secondary colors
    secondary = BrandColors.Neutral300,
    onSecondary = BrandColors.Neutral900,
    secondaryContainer = BrandColors.Neutral700,
    onSecondaryContainer = BrandColors.Neutral100,

    // Tertiary
    tertiary = BrandColors.Neutral400,
    onTertiary = BrandColors.Neutral900,

    // Background & Surface
    background = BrandColors.Neutral900,
    onBackground = BrandColors.Neutral100,
    surface = BrandColors.Neutral800,
    onSurface = BrandColors.Neutral100,
    surfaceVariant = BrandColors.Neutral700,
    onSurfaceVariant = BrandColors.Neutral300,

    // Outline & borders
    outline = BrandColors.Neutral600,
    outlineVariant = BrandColors.Neutral700,

    // Error
    error = Color(0xFFEF4444),
    onError = Color.White,
    errorContainer = Color(0xFF7F1D1D),
    onErrorContainer = Color(0xFFFECACA),
)
 
@Composable
fun YiglyCheckerTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}