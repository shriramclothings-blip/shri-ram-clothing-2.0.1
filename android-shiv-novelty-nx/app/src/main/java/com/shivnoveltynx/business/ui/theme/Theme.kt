package com.shivnoveltynx.business.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * High-contrast official Shiv Novelty NX palette (#111111 ink + #FBF8F1 warm ivory).
 * Every button, input, chip, switch, icon, and dialog helper enforces explicit WCAG AA/AAA
 * foreground/background contrast across all Android OEMs (Android 7.0 through Android 15+).
 */
object MonoColors {
    val InkBlack = Color(0xFF111111)
    val Charcoal = Color(0xFF2C2A27)
    val Graphite = Color(0xFF3E3A35)
    val SlateText = Color(0xFF2C2A27)      // matched to official logo ink charcoal
    val MutedText = Color(0xFF54504A)      // darkened warm taupe for sharp contrast on ivory/white
    val Hairline = Color(0xFFD8D0C1)       // crisp warm ivory card border
    val InputBorder = Color(0xFF5E5A54)    // high-contrast input & outlined button border
    val SoftGrey = Color(0xFFFBF8F1)       // official logo warm ivory cream background
    val Surface = Color(0xFFFFFFFF)
    val ChipGrey = Color(0xFFEBE4D6)       // warm cream chip & disabled surface
    val DarkChip = Color(0xFF1A1917)
    val DarkMuted = Color(0xFFECE6D6)      // bright ivory secondary text on dark headers/cards
    val AlertBorder = Color(0xFF4A4640)
    val ErrorRed = Color(0xFFB91C1C)
    val SuccessGreen = Color(0xFF15803D)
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
    error = MonoColors.ErrorRed,
    onError = Color.White,
)

private val SnnxTypography = Typography(
    headlineLarge = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Black, letterSpacing = (-0.5).sp, color = MonoColors.InkBlack),
    headlineMedium = TextStyle(fontSize = 21.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.3).sp, color = MonoColors.InkBlack),
    titleLarge = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack),
    titleMedium = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold, color = MonoColors.InkBlack),
    bodyLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, color = MonoColors.InkBlack),
    bodyMedium = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Normal, color = MonoColors.SlateText),
    labelLarge = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.2.sp, color = MonoColors.InkBlack),
    labelMedium = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.3.sp, color = MonoColors.MutedText),
    labelSmall = TextStyle(fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.6.sp, color = MonoColors.MutedText),
)

@Composable
fun monoInputColors() = OutlinedTextFieldDefaults.colors(
    focusedTextColor = MonoColors.InkBlack,
    unfocusedTextColor = MonoColors.InkBlack,
    disabledTextColor = MonoColors.MutedText,
    focusedContainerColor = Color.White,
    unfocusedContainerColor = Color.White,
    disabledContainerColor = MonoColors.SoftGrey,
    focusedBorderColor = MonoColors.InkBlack,
    unfocusedBorderColor = MonoColors.InputBorder,
    disabledBorderColor = MonoColors.Hairline,
    focusedLabelColor = MonoColors.InkBlack,
    unfocusedLabelColor = MonoColors.MutedText,
    focusedPlaceholderColor = MonoColors.MutedText,
    unfocusedPlaceholderColor = MonoColors.MutedText,
    focusedLeadingIconColor = MonoColors.InkBlack,
    unfocusedLeadingIconColor = MonoColors.SlateText,
    focusedTrailingIconColor = MonoColors.InkBlack,
    unfocusedTrailingIconColor = MonoColors.SlateText,
    errorBorderColor = MonoColors.ErrorRed,
    errorLabelColor = MonoColors.ErrorRed,
    errorTextColor = MonoColors.InkBlack,
    cursorColor = MonoColors.InkBlack,
)

@Composable
fun monoPrimaryButtonColors() = ButtonDefaults.buttonColors(
    containerColor = MonoColors.InkBlack,
    contentColor = Color.White,
    disabledContainerColor = MonoColors.ChipGrey,
    disabledContentColor = MonoColors.MutedText,
)

@Composable
fun monoSecondaryButtonColors() = ButtonDefaults.buttonColors(
    containerColor = MonoColors.Charcoal,
    contentColor = Color.White,
    disabledContainerColor = MonoColors.ChipGrey,
    disabledContentColor = MonoColors.MutedText,
)

@Composable
fun monoOutlinedButtonColors() = ButtonDefaults.outlinedButtonColors(
    containerColor = Color.White,
    contentColor = MonoColors.InkBlack,
    disabledContainerColor = MonoColors.SoftGrey,
    disabledContentColor = MonoColors.MutedText,
)

fun monoOutlinedBorder() = BorderStroke(1.2.dp, MonoColors.InputBorder)

@Composable
fun monoSwitchColors() = SwitchDefaults.colors(
    checkedThumbColor = Color.White,
    checkedTrackColor = MonoColors.InkBlack,
    checkedBorderColor = MonoColors.InkBlack,
    uncheckedThumbColor = MonoColors.InkBlack,
    uncheckedTrackColor = MonoColors.ChipGrey,
    uncheckedBorderColor = MonoColors.InputBorder,
)

@Composable
fun SnnxTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MonochromeScheme,
        typography = SnnxTypography,
        content = content,
    )
}
