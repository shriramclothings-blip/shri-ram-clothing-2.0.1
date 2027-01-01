package com.shivnoveltynx.business.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Strictly monochromatic industrial design system for Shiv Novelty NX Business Control Panel.
 * Zero neon colours, zero colourful gradients, zero decorative clutter.
 */
object MonoColors {
    val InkBlack = Color(0xFF0B0B0C)
    val Charcoal = Color(0xFF1C1C1E)
    val Graphite = Color(0xFF3A3A3C)
    val SlateText = Color(0xFF52525B)
    val MutedText = Color(0xFF71717A)
    val Hairline = Color(0xFFE4E4E7)
    val SoftGrey = Color(0xFFF4F4F5)
    val Surface = Color(0xFFFFFFFF)
    val ChipGrey = Color(0xFFECECEF)
    val DarkChip = Color(0xFF18181B)
    val AlertBorder = Color(0xFF27272A)
}

private val MonochromeScheme = lightColorScheme(
    primary = MonoColors.InkBlack,
    onPrimary = Color.White,
    primaryContainer = MonoColors.ChipGrey,
    onPrimaryContainer = MonoColors.InkBlack,
    secondary = MonoColors.Charcoal,
    onSecondary = Color.White,
    secondaryContainer = MonoColors.SoftGrey,
    onSecondaryContainer = MonoColors.InkBlack,
    background = MonoColors.SoftGrey,
    onBackground = MonoColors.InkBlack,
    surface = MonoColors.Surface,
    onSurface = MonoColors.InkBlack,
    surfaceVariant = MonoColors.SoftGrey,
    onSurfaceVariant = MonoColors.SlateText,
    outline = MonoColors.Hairline,
    outlineVariant = Color(0xFFEEEEF0),
    error = MonoColors.InkBlack,
    onError = Color.White,
)

private val SnnxTypography = Typography(
    headlineLarge = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Black, letterSpacing = (-0.5).sp, color = MonoColors.InkBlack),
    headlineMedium = TextStyle(fontSize = 21.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.3).sp, color = MonoColors.InkBlack),
    titleLarge = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack),
    titleMedium = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack),
    bodyLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MonoColors.InkBlack),
    bodyMedium = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Normal, color = MonoColors.SlateText),
    labelLarge = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.2.sp),
    labelMedium = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.3.sp, color = MonoColors.MutedText),
    labelSmall = TextStyle(fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.6.sp, color = MonoColors.MutedText),
)

@Composable
fun SnnxTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MonochromeScheme,
        typography = SnnxTypography,
        content = content,
    )
}
