package com.shivnoveltynx.business.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shivnoveltynx.business.ui.theme.MonoColors

@Composable
fun MonoTopBar(
    title: String,
    subtitle: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Surface(color = MonoColors.InkBlack, modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (leading != null) {
                leading()
                Spacer(Modifier.width(12.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(title, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (!subtitle.isNullOrBlank()) {
                    Text(subtitle, color = MonoColors.DarkMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (trailing != null) trailing()
        }
    }
}

@Composable
fun MonoCard(
    modifier: Modifier = Modifier,
    dark: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        modifier = modifier,
        color = if (dark) MonoColors.InkBlack else MonoColors.Surface,
        contentColor = if (dark) Color.White else MonoColors.InkBlack,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, if (dark) MonoColors.AlertBorder else MonoColors.Hairline),
    ) {
        Column(modifier = Modifier.padding(14.dp), content = content)
    }
}

@Composable
fun MonoStatTile(
    label: String,
    value: String,
    icon: ImageVector? = null,
    modifier: Modifier = Modifier,
) {
    MonoCard(modifier = modifier) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = MonoColors.InkBlack, modifier = Modifier.size(18.dp))
            Spacer(Modifier.height(6.dp))
        }
        Text(value, fontWeight = FontWeight.Black, fontSize = 19.sp, color = MonoColors.InkBlack, maxLines = 1)
        Spacer(Modifier.height(2.dp))
        Text(label, fontSize = 11.sp, color = MonoColors.MutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun StatusPill(status: String) {
    val upper = status.uppercase()
    val filled = upper in listOf("OUT OF STOCK", "NOT FOUND", "DISCONTINUED", "CANCELLED")
    val outlined = upper in listOf("LOW STOCK", "RESERVED", "PENDING")
    Surface(
        color = when {
            filled -> MonoColors.InkBlack
            outlined -> MonoColors.Surface
            else -> MonoColors.ChipGrey
        },
        shape = RoundedCornerShape(999.dp),
        border = BorderStroke(1.dp, if (outlined) MonoColors.InkBlack else Color.Transparent),
    ) {
        Text(
            text = upper,
            color = if (filled) Color.White else MonoColors.InkBlack,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.4.sp,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
        )
    }
}

@Composable
fun TrendLineChart(values: List<Double>, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        if (values.size < 2) {
            drawLine(
                color = MonoColors.Hairline,
                start = Offset(0f, size.height * 0.7f),
                end = Offset(size.width, size.height * 0.7f),
                strokeWidth = 3f,
            )
            return@Canvas
        }
        val maxVal = values.maxOrNull()?.coerceAtLeast(1.0) ?: 1.0
        val minVal = values.minOrNull() ?: 0.0
        val span = (maxVal - minVal).coerceAtLeast(1.0)
        val stepX = size.width / (values.size - 1)
        val path = Path()
        values.forEachIndexed { idx, v ->
            val x = idx * stepX
            val y = size.height - ((v - minVal) / span).toFloat() * (size.height * 0.8f) - size.height * 0.1f
            if (idx == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, color = MonoColors.InkBlack, style = Stroke(width = 4f, cap = StrokeCap.Round))
    }
}

@Composable
fun SectionHeader(title: String, actionLabel: String? = null, onAction: (() -> Unit)? = null) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, color = MonoColors.InkBlack, modifier = Modifier.weight(1f))
        if (actionLabel != null && onAction != null) {
            TextButton(
                onClick = onAction,
                colors = ButtonDefaults.textButtonColors(contentColor = MonoColors.InkBlack),
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
            ) {
                Text(actionLabel, color = MonoColors.InkBlack, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
fun MonoLoadingBox(label: String = "Loading...") {
    Box(
        modifier = Modifier.fillMaxWidth().padding(32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = MonoColors.InkBlack, strokeWidth = 2.5.dp, modifier = Modifier.size(28.dp))
            Spacer(Modifier.height(10.dp))
            Text(label, fontSize = 12.sp, color = MonoColors.MutedText)
        }
    }
}
