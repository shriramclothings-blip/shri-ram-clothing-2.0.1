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
    val InkBlack = Color(0xFF0B0B0C)
    val Charcoal = Color(0xFF1C1C1E)
    val Graphite = Color(0xFF27272A)
    val SlateText = Color(0xFF27272A)      // darkened from #52525B for crisp readability
    val MutedText = Color(0xFF52525B)      // darkened from #71717A for strong contrast on white/grey
    val Hairline = Color(0xFFD4D4D8)       // clearer card borders
    val InputBorder = Color(0xFF71717A)    // crisp input & outlined button borders
    val SoftGrey = Color(0xFFF4F4F5)
    val Surface = Color(0xFFFFFFFF)
    val ChipGrey = Color(0xFFE4E4E7)
    val DarkChip = Color(0xFF18181B)
    val DarkMuted = Color(0xFFE4E4E7)      // crisp secondary text on dark surfaces
    val AlertBorder = Color(0xFF3F3F46)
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
