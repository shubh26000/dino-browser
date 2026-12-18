package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.progressSemantics
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.DinoPalette
import com.shubh26000.dinobrowser.ui.LocalDinoMotion

internal fun browserChromeTint(palette: DinoPalette, source: Color?): Color {
    val base = Color(palette.surface)
    if (source == null) return base
    // Keep site colors inside the selected light or dark contrast range.
    val floor = if (palette.light) .72f else .055f
    val span = if (palette.light) .26f else .27f
    val tone = Color(floor + source.red * span, floor + source.green * span, floor + source.blue * span)
    return lerp(base, tone, .78f)
}

@Composable
internal fun PageLoadLine(tabId: String, progress: Int, visible: Boolean, modifier: Modifier = Modifier) {
    val motion = LocalDinoMotion.current
    val fade = DinoMotion.duration(motion, 130)
    val leading = MaterialTheme.colorScheme.primary
    val trailing = lerp(leading, MaterialTheme.colorScheme.onSurface, .45f)
    key(tabId) {
        AnimatedVisibility(
            visible = visible,
            modifier = modifier,
            enter = if (fade == 0) EnterTransition.None else fadeIn(tween(fade)),
            exit = if (fade == 0) ExitTransition.None else fadeOut(tween(fade))
        ) {
            val fraction = progress.coerceIn(0, 100) / 100f
            val displayed by animateFloatAsState(
                fraction.coerceAtLeast(.035f),
                tween(DinoMotion.duration(motion, 150), easing = DinoMotion.standard),
                label = "page load progress"
            )
            Canvas(Modifier.fillMaxWidth().padding(horizontal = 13.dp).height(3.dp).progressSemantics(fraction)) {
                val rtl = layoutDirection == LayoutDirection.Rtl
                val width = size.width * displayed
                val left = if (rtl) size.width - width else 0f
                drawRoundRect(
                    brush = Brush.horizontalGradient(
                        if (rtl) listOf(trailing, leading) else listOf(leading, trailing),
                        startX = left,
                        endX = left + width
                    ),
                    topLeft = Offset(left, 0f),
                    size = Size(width, size.height),
                    cornerRadius = CornerRadius(size.height / 2f)
                )
            }
        }
    }
}

internal val readPageColorScript = """
    (() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const paint = canvas.getContext('2d', {willReadFrequently: true});
        if (!paint || !document.documentElement) return null;
        const root = getComputedStyle(document.documentElement);
        const layer = color => {
            paint.fillStyle = 'transparent';
            paint.fillStyle = color;
            paint.fillRect(0, 0, 1, 1);
        };
        layer(root.colorScheme === 'dark' ? '#121212' : '#ffffff');
        layer(root.backgroundColor);
        if (document.body) layer(getComputedStyle(document.body).backgroundColor);
        for (const meta of document.querySelectorAll('meta[name="theme-color" i]')) {
            const color = meta.content.trim();
            if (meta.media && !matchMedia(meta.media).matches) continue;
            if (!CSS.supports('color', color) || /^(currentcolor|inherit|initial|unset|revert(-layer)?)$/i.test(color)) continue;
            layer(color);
            break;
        }
        const [red, green, blue] = paint.getImageData(0, 0, 1, 1).data;
        return '#' + [red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join('');
    })()
""".trimIndent()
