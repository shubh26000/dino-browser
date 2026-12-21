package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

internal class PageSweep {
    val shape = RoundedCornerShape(24.dp)
    var progress by mutableFloatStateOf(0f)
        private set
    var left by mutableStateOf(true)
        private set
    var y by mutableFloatStateOf(0f)
        private set

    private var settling: kotlinx.coroutines.Job? = null

    fun settle(scope: kotlinx.coroutines.CoroutineScope) {
        if (progress <= 0f) return
        settling?.cancel()
        settling = scope.launch {
            androidx.compose.animation.core.animate(
                initialValue = progress,
                targetValue = 0f,
                animationSpec = androidx.compose.animation.core.tween(165)
            ) { value, _ -> progress = value }
        }
    }

    fun follow(value: Float, touchY: Float, fromLeft: Boolean) {
        settling?.cancel()
        settling = null
        left = fromLeft
        y = touchY
        progress = value.coerceIn(0f, 1f)
    }
    fun release() {
        settling?.cancel()
        progress = 0f
    }
}

// Read progress in draw and layer scopes so a swipe never recomposes the WebView.
@Composable
internal fun BackEdge(sweep: PageSweep) {
    val tint = MaterialTheme.colorScheme.primaryContainer
    val ink = MaterialTheme.colorScheme.onPrimaryContainer
    var top by remember { mutableFloatStateOf(0f) }
    val wave = remember { Path() }
    Canvas(Modifier.fillMaxSize().onGloballyPositioned { top = it.positionInWindow().y }) {
        val p = sweep.progress
        if (p <= 0f) return@Canvas
        val dir = if (sweep.left) 1f else -1f
        val x = if (sweep.left) 0f else size.width
        val r = minOf(90.dp.toPx(), size.height / 2)
        val y = (sweep.y - top).coerceIn(r, size.height - r)
        val depth = dir * 64.dp.toPx() * kotlin.math.sqrt(p)
        wave.reset()
        wave.moveTo(x, y - r)
        wave.cubicTo(x, y - r * .45f, x + depth, y - r * .48f, x + depth, y)
        wave.cubicTo(x + depth, y + r * .48f, x, y + r * .45f, x, y + r)
        wave.close()
        drawPath(wave, tint, alpha = .92f)
        val a = (p * 5).coerceAtMost(1f)
        val tip = Offset(x + depth * .42f, y)
        for (sign in -1..1 step 2) {
            drawLine(ink, tip, tip + Offset(dir * 8.dp.toPx(), sign * 8.dp.toPx()), 3.dp.toPx(), StrokeCap.Round, alpha = a)
        }
    }
}
