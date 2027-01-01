package com.shubh26000.dinobrowser.browser

import android.annotation.SuppressLint
import android.os.SystemClock
import android.view.MotionEvent
import android.webkit.WebView
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.ui.DinoMetrics
import kotlin.math.abs
import kotlin.math.roundToInt

internal fun historyDirection(dx: Float, dy: Float, distance: Float, inverted: Boolean): Int {
    if (abs(dx) < distance || abs(dx) < abs(dy) * 1.7f) return 0
    return if ((dx > 0) != inverted) -1 else 1
}

@SuppressLint("ClickableViewAccessibility")
internal fun installPageGestures(
    web: WebView,
    preferences: () -> Preferences,
    active: () -> Boolean,
    back: () -> Boolean,
    forward: () -> Unit,
    reload: () -> Unit,
    pull: (Float) -> Unit
) {
    val density = web.resources.displayMetrics.density
    var anchorX = 0f
    var anchorY = 0f
    var twoFingers = false
    var pinch = false
    var span = 0f
    var deltaX = 0f
    var deltaY = 0f
    var canRefresh = false
    var pulling = false
    var wheel = 0f
    var lastWheel = 0L
    fun navigate(direction: Int): Boolean = when (direction) {
        -1 -> back()
        1 -> if (web.canGoForward()) {
            forward()
            true
        } else {
            false
        }
        else -> false
    }
    web.setOnGenericMotionListener { _, event ->
        val prefs = preferences()
        if (!active() || !prefs.pageGestures) return@setOnGenericMotionListener false
        if (prefs.mouseHistory && event.actionMasked == MotionEvent.ACTION_BUTTON_PRESS) {
            return@setOnGenericMotionListener when (event.actionButton) {
                MotionEvent.BUTTON_BACK -> navigate(-1)
                MotionEvent.BUTTON_FORWARD -> navigate(1)
                else -> false
            }
        }
        if (prefs.horizontalWheel && event.actionMasked == MotionEvent.ACTION_SCROLL) {
            val x = event.getAxisValue(MotionEvent.AXIS_HSCROLL)
            val y = event.getAxisValue(MotionEvent.AXIS_VSCROLL)
            if (abs(x) <= abs(y) * 1.7f || web.canScrollHorizontally(if (x > 0) -1 else 1)) return@setOnGenericMotionListener false
            val now = SystemClock.uptimeMillis()
            if (now - lastWheel > 180) wheel = 0f
            lastWheel = now
            wheel += x
            val direction = historyDirection(wheel, 0f, (prefs.gestureDistance / 24f).coerceAtLeast(2f), prefs.invertGestures)
            if (direction != 0) {
                wheel = 0f
                return@setOnGenericMotionListener navigate(direction)
            }
        }
        false
    }
    web.setOnTouchListener { _, event ->
        val prefs = preferences()
        if (!active() || !prefs.pageGestures || event.actionMasked == MotionEvent.ACTION_CANCEL) {
            pull(0f)
            pulling = false
            canRefresh = false
            twoFingers = false
            return@setOnTouchListener false
        }
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                anchorX = event.x
                anchorY = event.y
                pulling = false
                pull(0f)
                canRefresh = prefs.pullRefresh && web.scrollY == 0 && event.y < 144 * density
                twoFingers = false
                pinch = false
                deltaX = 0f
                deltaY = 0f
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                canRefresh = false
                pull(0f)
                if (pulling) return@setOnTouchListener true
                if (event.pointerCount == 2) {
                    twoFingers = true
                    anchorX = (event.getX(0) + event.getX(1)) / 2
                    anchorY = (event.getY(0) + event.getY(1)) / 2
                    span = spacing(event)
                } else {
                    pinch = true
                }
            }
            MotionEvent.ACTION_MOVE, MotionEvent.ACTION_POINTER_UP -> if (twoFingers && event.pointerCount == 2) {
                deltaX = (event.getX(0) + event.getX(1)) / 2 - anchorX
                deltaY = (event.getY(0) + event.getY(1)) / 2 - anchorY
                if (abs(spacing(event) - span) > 24 * density) pinch = true
            } else if (canRefresh && event.pointerCount == 1) {
                val dy = (event.y - anchorY) / density
                val dx = abs(event.x - anchorX) / density
                if (!pulling && (dy < -8 || dx > 24 || web.canScrollVertically(-1))) canRefresh = false
                if (canRefresh && !pulling && dy > 12 && dy > dx * 1.7f) {
                    // End WebView's overscroll before taking over the pull. Never move the page itself.
                    val cancel = MotionEvent.obtain(event)
                    cancel.action = MotionEvent.ACTION_CANCEL
                    web.onTouchEvent(cancel)
                    cancel.recycle()
                    pulling = true
                }
                if (pulling) pull(refreshFraction(dy))
            }
            MotionEvent.ACTION_UP -> {
                if (twoFingers && !pinch && !web.canScrollHorizontally(if (deltaX > 0) -1 else 1)) {
                    val direction = historyDirection(deltaX, deltaY, prefs.gestureDistance * density, prefs.invertGestures)
                    if (direction != 0) web.post { if (active()) navigate(direction) }
                } else if (pulling && canRefresh && refreshFraction((event.y - anchorY) / density) >= 1f && !web.canScrollVertically(-1)) {
                    web.post { if (active()) reload() }
                }
                twoFingers = false
                canRefresh = false
                pull(0f)
                val consumed = pulling
                pulling = false
                return@setOnTouchListener consumed
            }
        }
        pulling
    }
}

internal fun refreshFraction(distanceDp: Float): Float = ((distanceDp - 12f) / 108f).coerceIn(0f, 1.2f)

private fun spacing(event: MotionEvent): Float = kotlin.math.hypot(event.getX(0) - event.getX(1), event.getY(0) - event.getY(1))

@Composable
internal fun GestureSetup(prefs: Preferences, apply: (Int) -> Unit, close: () -> Unit) {
    val density = LocalDensity.current.density
    var dx by remember { mutableFloatStateOf(0f) }
    var dy by remember { mutableFloatStateOf(0f) }
    var samples by remember { mutableStateOf(emptyList<Float>()) }
    var status by remember { mutableStateOf("Swipe horizontally three times") }
    val suggestion = if (samples.size < 3) null else (samples.sorted()[1] * .65f).roundToInt().coerceIn(36, 144)
    OverlaySurface("Gesture setup", prefs, Detent.Half, {}, close) {
        Column(Modifier.padding(DinoMetrics.gutter)) {
            Text("Practice a natural horizontal swipe. Dino uses your three samples to suggest a distance.")
            Box(
                Modifier.fillMaxWidth().height(125.dp).background(MaterialTheme.colorScheme.surfaceVariant).pointerInput(density) {
                    detectDragGestures(
                        onDragStart = {
                            dx = 0f
                            dy = 0f
                        },
                        onDragEnd = {
                            if (historyDirection(dx, dy, 35 * density, false) == 0) {
                                status = "Cancelled · swipe farther and more horizontally"
                            } else {
                                samples = (samples + abs(dx) / density).takeLast(3)
                                status = "${samples.size}/3 swipes"
                            }
                        }
                    ) { change, movement ->
                        change.consume()
                        dx += movement.x
                        dy += movement.y
                    }
                },
                contentAlignment = Alignment.Center
            ) { Text(status) }
            Button(enabled = suggestion != null, onClick = { suggestion?.let(apply) }) {
                Text(suggestion?.let { "Use $it dp" } ?: "Use recommended distance")
            }
        }
    }
}
