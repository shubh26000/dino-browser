package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import kotlinx.coroutines.flow.collectLatest

@Composable
internal fun PullRefreshIndicator(tab: WebTab, modifier: Modifier) {
    val motion = LocalDinoMotion.current
    val reveal = remember(tab) { Animatable(0f) }
    val arc = remember(tab) { Animatable(0f) }
    val colors = MaterialTheme.colorScheme
    LaunchedEffect(tab, motion) {
        snapshotFlow { tab.pull to tab.refreshing }.collectLatest { (drag, busy) ->
            if (drag > 0f) {
                reveal.snapTo(drag)
            } else {
                reveal.animateTo(if (busy) .94f else 0f, tween(DinoMotion.duration(motion, 215), easing = DinoMotion.standard))
            }
        }
    }
    LaunchedEffect(tab, motion) {
        snapshotFlow { if (tab.refreshing) tab.progress else null }.collectLatest { progress ->
            if (progress == null) arc.snapTo(0f) else arc.animateTo(progress / 100f, tween(DinoMotion.duration(motion, 180)))
        }
    }
    Canvas(
        modifier.size(42.dp).graphicsLayer {
            val amount = reveal.value
            alpha = (amount * 3f).coerceIn(0f, 1f)
            translationY = size.height * (1.35f * amount - 1f)
            scaleX = .72f + .28f * amount.coerceAtMost(1f)
            scaleY = scaleX
        }
    ) {
        val amount = reveal.value
        if (amount <= 0f) return@Canvas
        drawCircle(colors.surfaceContainerHigh)
        val radius = 10.dp.toPx()
        val inset = center - Offset(radius, radius)
        val diameter = Size(radius * 2, radius * 2)
        drawArc(
            colors.primary,
            -90f + amount * 90f + arc.value * 270f,
            if (tab.refreshing) 90f + arc.value * 260f else amount.coerceAtMost(1f) * 350f,
            false,
            inset,
            diameter,
            style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round)
        )
    }
}
