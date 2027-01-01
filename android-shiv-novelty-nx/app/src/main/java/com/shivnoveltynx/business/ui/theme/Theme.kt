package com.shivnoveltynx.business.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * High-contrast monochromatic industrial design system for Shiv Novelty NX Business Control Panel.
 * Tuned for WCAG AA/AAA readability on every screen, button, input, dialog, and card.
 */
object MonoColors {
    val InkBlack = Color(0xFF111111)
    val Charcoal = Color(0xFF2C2A27)
    val Graphite = Color(0xFF3E3A35)
    val SlateText = Color(0xFF2C2A27)      // matched to official logo ink charcoal
    val MutedText = Color(0xFF5C5852)      // warm taupe for strong WCAG contrast on ivory/white
    val Hairline = Color(0xFFDFD8CA)       // warm ivory card border
    val InputBorder = Color(0xFF6E6A63)    // crisp input & outlined button border
    val SoftGrey = Color(0xFFFBF8F1)       // official logo warm ivory cream background
    val Surface = Color(0xFFFFFFFF)
    val ChipGrey = Color(0xFFEFE9DD)       // soft cream chip surface
    val DarkChip = Color(0xFF1A1917)
    val DarkMuted = Color(0xFFE5DEC9)      // warm ivory secondary text on dark surfaces
    val AlertBorder = Color(0xFF4A4640)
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
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color.White,
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color.White,
    surfaceContainerHighest = MonoColors.SoftGrey,
    outline = MonoColors.InputBorder,
    outlineVariant = MonoColors.Hairline,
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
fun monoInputColors() = OutlinedTextFieldDefaults.colors(
    focusedTextColor = MonoColors.InkBlack,
    unfocusedTextColor = MonoColors.InkBlack,
    focusedContainerColor = Color.White,
    unfocusedContainerColor = Color.White,
    focusedBorderColor = MonoColors.InkBlack,
    unfocusedBorderColor = MonoColors.InputBorder,
    focusedLabelColor = MonoColors.InkBlack,
    unfocusedLabelColor = MonoColors.MutedText,
    focusedPlaceholderColor = MonoColors.MutedText,
    unfocusedPlaceholderColor = MonoColors.MutedText,
    cursorColor = MonoColors.InkBlack,
)

@Composable
fun SnnxTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MonochromeScheme,
        typography = SnnxTypography,
        content = content,
    )
}
