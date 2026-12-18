package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.shubh26000.dinobrowser.ui.DinoMotion
import kotlin.math.abs
import kotlin.math.sign
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

internal fun shouldDismissTab(distance: Float, width: Float, velocity: Float, flingSpeed: Float): Boolean {
    if (width <= 0f) return false
    val travel = abs(distance) / width
    return travel >= .48f || (travel >= .14f && abs(velocity) >= flingSpeed && distance * velocity > 0f)
}

@Composable
internal fun Modifier.swipeTabToClose(enabled: Boolean, motion: Boolean, onClose: () -> Unit): Modifier {
    val close by rememberUpdatedState(onClose)
    val scope = rememberCoroutineScope()
    var offset by remember(enabled) { mutableFloatStateOf(0f) }
    var moving by remember(enabled) { mutableStateOf(false) }
    var exiting by remember(enabled) { mutableStateOf(false) }
    var settling by remember { mutableStateOf<Job?>(null) }
    if (!enabled) return this
    // Keep the hit area stationary. Only the rendered layer follows the finger.
    return zIndex(if (moving) 1f else 0f).pointerInput(motion) {
        val tracker = VelocityTracker()
        fun settle(velocity: Float, cancelled: Boolean) {
            if (exiting) return
            val width = size.width.toFloat()
            val dismiss = !cancelled && shouldDismissTab(offset, width, velocity, 850.dp.toPx())
            exiting = dismiss
            settling = scope.launch {
                if (motion && offset != 0f) {
                    val target = if (dismiss) sign(offset) * maxOf(width * 1.18f, abs(offset)) else 0f
                    animate(
                        initialValue = offset,
                        targetValue = target,
                        initialVelocity = velocity.coerceIn(-width * 5, width * 5),
                        animationSpec = if (dismiss) tween(145, easing = DinoMotion.exit) else spring(dampingRatio = .82f, stiffness = 525f)
                    ) { value, _ -> offset = value }
                }
                if (dismiss) {
                    close()
                } else {
                    offset = 0f
                    moving = false
                }
            }
        }
        detectHorizontalDragGestures(
            onDragStart = {
                if (!exiting) {
                    settling?.cancel()
                    moving = true
                    tracker.resetTracking()
                }
            },
            onHorizontalDrag = { change, amount ->
                if (!exiting) {
                    tracker.addPosition(change.uptimeMillis, change.position)
                    offset += amount
                }
            },
            onDragEnd = { settle(tracker.calculateVelocity().x, false) },
            onDragCancel = { settle(0f, true) }
        )
    }.graphicsLayer {
        val progress = (abs(offset) / size.width.coerceAtLeast(1f)).coerceIn(0f, 1f)
        translationX = offset
        alpha = 1f - progress * (if (exiting) 1f else .82f)
    }
}
