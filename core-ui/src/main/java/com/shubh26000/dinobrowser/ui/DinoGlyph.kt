package com.shubh26000.dinobrowser.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

enum class Glyph {
    Back,
    Forward,
    Reload,
    Stop,
    Close,
    Add,
    Home,
    Search,
    Bookmark,
    Tabs,
    Menu,
    Globe
}

@Composable
fun DinoIconButton(glyph: Glyph, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    IconButton(onClick = onClick, enabled = enabled, modifier = Modifier.semantics { contentDescription = label }) {
        val palette = LocalDinoPalette.current
        DinoGlyph(glyph, Color(if (enabled) palette.text else palette.muted).copy(alpha = if (enabled) 1f else 0.46f))
    }
}

@Composable
fun DinoGlyph(glyph: Glyph, color: Color) {
    Canvas(Modifier.size(24.dp)) {
        scale(size.width / 24f, size.height / 24f, pivot = Offset.Zero) {
            val stroke = Stroke(1.7f, cap = StrokeCap.Round, join = StrokeJoin.Round)
            fun path(draw: Path.() -> Unit) = drawPath(Path().apply(draw), color, style = stroke)
            fun line(x: Float, y: Float, toX: Float, toY: Float) = drawLine(color, Offset(x, y), Offset(toX, toY), 1.7f, StrokeCap.Round)
            when (glyph) {
                Glyph.Back -> path {
                    moveTo(19f, 12f)
                    lineTo(5f, 12f)
                    lineTo(11f, 6f)
                    moveTo(5f, 12f)
                    lineTo(11f, 18f)
                }
                Glyph.Forward -> path {
                    moveTo(5f, 12f)
                    lineTo(19f, 12f)
                    lineTo(13f, 6f)
                    moveTo(19f, 12f)
                    lineTo(13f, 18f)
                }
                Glyph.Reload -> {
                    drawArc(color, -44f, 317f, false, Offset(4f, 4f), androidx.compose.ui.geometry.Size(16f, 16f), style = stroke)
                    path {
                        moveTo(14.7f, 10.9f)
                        lineTo(19.9f, 10.9f)
                        lineTo(19.9f, 5.8f)
                    }
                }
                Glyph.Stop -> path {
                    moveTo(7f, 7f)
                    lineTo(17f, 7f)
                    lineTo(17f, 17f)
                    lineTo(7f, 17f)
                    close()
                }
                Glyph.Close -> {
                    line(6f, 6f, 18f, 18f)
                    line(6f, 18f, 18f, 6f)
                }
                Glyph.Add -> {
                    line(5f, 12f, 19f, 12f)
                    line(12f, 5f, 12f, 19f)
                }
                Glyph.Home -> path {
                    moveTo(3f, 11f)
                    lineTo(12f, 3f)
                    lineTo(21f, 11f)
                    lineTo(18.5f, 11f)
                    lineTo(18.5f, 20f)
                    lineTo(5.5f, 20f)
                    lineTo(5.5f, 11f)
                    close()
                }
                Glyph.Search -> {
                    drawCircle(color, 5.8f, Offset(10.3f, 10.3f), style = stroke)
                    line(14.6f, 14.6f, 20.5f, 20.5f)
                }
                Glyph.Bookmark -> path {
                    moveTo(6f, 4f)
                    lineTo(18f, 4f)
                    lineTo(18f, 20f)
                    lineTo(12f, 16f)
                    lineTo(6f, 20f)
                    close()
                }
                Glyph.Tabs -> {
                    drawRoundRect(
                        color,
                        Offset(3f, 7f),
                        androidx.compose.ui.geometry.Size(14f, 14f),
                        androidx.compose.ui.geometry.CornerRadius(3f),
                        style = stroke
                    )
                    path {
                        moveTo(9f, 3f)
                        lineTo(18f, 3f)
                        quadraticTo(21f, 3f, 21f, 6f)
                        lineTo(21f, 16f)
                    }
                }
                Glyph.Menu -> {
                    line(4f, 7f, 20f, 7f)
                    line(4f, 12f, 16f, 12f)
                    line(4f, 17f, 12f, 17f)
                }
                Glyph.Globe -> {
                    drawCircle(color, 8f, Offset(12f, 12f), style = stroke)
                    drawOval(color, Offset(8.5f, 4f), androidx.compose.ui.geometry.Size(7f, 16f), style = stroke)
                    line(4f, 12f, 20f, 12f)
                }
            }
        }
    }
}
