package com.shubh26000.dinobrowser.ui

import android.animation.ValueAnimator
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import com.shubh26000.dinobrowser.data.MotionMode

val LocalDinoMotion = staticCompositionLocalOf { MotionMode.Off }

object DinoMotion {
    val enter = CubicBezierEasing(.16f, 1f, .30f, 1f)
    val exit = CubicBezierEasing(.4f, 0f, .9f, .8f)
    val standard = CubicBezierEasing(.2f, .72f, .2f, 1f)

    fun effective(preference: MotionMode): MotionMode = if (ValueAnimator.areAnimatorsEnabled()) preference else MotionMode.Off

    fun duration(mode: MotionMode, normal: Int, reduced: Int = 85): Int = when (mode) {
        MotionMode.System -> normal
        MotionMode.Reduced -> reduced
        MotionMode.Off -> 0
    }
}

@Composable
fun Modifier.revealDinoContent(
    destination: Any?,
    distance: Dp = 12.dp,
    enabled: Boolean = true,
    initialAlpha: Float = .55f
): Modifier {
    val mode = LocalDinoMotion.current
    if (!enabled || mode == MotionMode.Off) return this
    val progress = remember(destination, mode) { Animatable(0f) }
    LaunchedEffect(progress) {
        progress.animateTo(1f, tween(DinoMotion.duration(mode, 210), easing = DinoMotion.enter))
    }
    return graphicsLayer {
        val position = progress.value
        alpha = lerp(initialAlpha, 1f, position)
        if (mode == MotionMode.System) translationY = distance.toPx() * (1f - position)
    }
}
