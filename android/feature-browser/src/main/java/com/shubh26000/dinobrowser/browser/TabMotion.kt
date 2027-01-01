package com.shubh26000.dinobrowser.browser

import android.graphics.Bitmap
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import com.shubh26000.dinobrowser.ui.DinoMotion
import kotlin.math.roundToInt

internal class TabMorph(
    val origin: Rect,
    val thumbnail: Bitmap? = null,
    val opensBoard: Boolean = false
)

@Composable
internal fun TabMorphLayer(
    morph: TabMorph,
    destination: Rect,
    root: Offset,
    surface: Color,
    accent: Color,
    completed: () -> Unit
) {
    val progress = remember(morph) { Animatable(0f) }
    val image = remember(morph) { morph.thumbnail?.asImageBitmap() }
    val end = remember(morph) { destination }
    val clip = remember { Path() }
    LaunchedEffect(morph) {
        progress.animateTo(1f, tween(if (morph.opensBoard) 245 else 215, easing = DinoMotion.standard))
        completed()
    }
    Canvas(Modifier.fillMaxSize().testTag("tab-morph")) {
        val fraction = progress.value
        val left = lerp(morph.origin.left, end.left, fraction) - root.x
        val top = lerp(morph.origin.top, end.top, fraction) - root.y
        val width = lerp(morph.origin.width, end.width, fraction)
        val height = lerp(morph.origin.height, end.height, fraction)
        if (width < 1f || height < 1f) return@Canvas
        val corner = if (morph.opensBoard) lerp(4.dp.toPx(), 14.dp.toPx(), fraction) else lerp(14.dp.toPx(), 4.dp.toPx(), fraction)
        val alpha = 1f - DinoMotion.standard.transform(((fraction - .65f) / .35f).coerceIn(0f, 1f))
        val shade = if (image == null) surface.copy(alpha = alpha * .12f) else surface.copy(alpha = alpha)
        drawRoundRect(shade, Offset(left, top), Size(width, height), CornerRadius(corner))
        image?.let {
            clip.reset()
            clip.addRoundRect(RoundRect(Rect(left, top, left + width, top + height), CornerRadius(corner)))
            clipPath(clip) {
                val scale = maxOf(width / it.width, height / it.height)
                val imageWidth = it.width * scale
                val imageHeight = it.height * scale
                drawImage(
                    it,
                    dstOffset = IntOffset((left + (width - imageWidth) / 2).roundToInt(), top.roundToInt()),
                    dstSize = IntSize(imageWidth.roundToInt(), imageHeight.roundToInt()),
                    alpha = alpha,
                    filterQuality = FilterQuality.Low
                )
            }
        }
        drawRoundRect(accent.copy(alpha = alpha * if (image == null) .35f else .7f), Offset(left, top), Size(width, height), CornerRadius(corner), style = androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
    }
}
