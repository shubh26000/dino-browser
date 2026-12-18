package com.shubh26000.dinobrowser.browser

import android.content.res.Configuration
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CornerSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.glass.GlassBackdrop
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import kotlin.math.roundToInt

internal val browserDockHeight = 50.dp
internal val browserDockGap = 4.dp
internal val browserDockInset = 10.dp
internal val floatingDockGap = 10.dp

internal val Configuration.usesInlineBrowserToolbar: Boolean
    get() = screenWidthDp >= 600 || screenWidthDp > screenHeightDp

@Composable
internal fun BrowserDock(
    collapsed: Boolean,
    expand: () -> Unit,
    tint: Color,
    engine: GlassEngine?,
    variant: GlassVariant,
    backdrop: GlassBackdrop? = null,
    controls: @Composable (Modifier) -> Unit
) {
    val quality = LocalGlassQuality.current
    val motion = LocalDinoMotion.current
    val expansion by animateFloatAsState(
        if (collapsed) 0f else 1f,
        if (motion == MotionMode.System) tween(if (collapsed) 210 else 235, easing = DinoMotion.standard) else snap(),
        label = "browser dock width"
    )
    val controlsVisible by remember { derivedStateOf { expansion >= .8f } }
    BoxWithConstraints(Modifier.fillMaxWidth().height(browserDockHeight)) {
        val available = maxWidth
        val shape = remember(available) {
            RoundedCornerShape(object : CornerSize {
                override fun toPx(shapeSize: Size, density: Density): Float = with(density) {
                    val span = (available - browserDockHeight).toPx().coerceAtLeast(1f)
                    val proportion = ((shapeSize.width - browserDockHeight.toPx()) / span).coerceIn(0f, 1f)
                    lerp(25.dp.toPx(), 22.dp.toPx(), proportion)
                }
            })
        }
        GlassSurface(
            Modifier.align(Alignment.CenterEnd).height(browserDockHeight).layout { child, constraints ->
                val minimum = browserDockHeight.roundToPx().coerceAtMost(constraints.maxWidth)
                val width = lerp(minimum.toFloat(), available.toPx(), expansion).roundToInt()
                    .coerceIn(minimum, constraints.maxWidth)
                val content = child.measure(Constraints.fixed(width, browserDockHeight.roundToPx()))
                layout(content.width, content.height) { content.placeRelative(0, 0) }
            },
            shape = shape,
            engine = engine,
            variant = variant,
            tint = tint,
            rimStrength = .68f,
            backdrop = backdrop
        ) {
            if (quality.tier != GlassTier.Solid) {
                val accent = MaterialTheme.colorScheme.primary
                Box(
                    Modifier.matchParentSize().background(
                        Brush.verticalGradient(
                            0f to Color.White.copy(alpha = .12f),
                            .42f to accent.copy(alpha = .045f),
                            .8f to Color.Transparent,
                            1f to Color.Black.copy(alpha = .08f)
                        )
                    )
                )
            }
            if (controlsVisible) {
                controls(
                    Modifier.fillMaxWidth().graphicsLayer {
                        alpha = ((expansion - .8f) * 5f).coerceIn(0f, 1f)
                    }
                )
            } else {
                val label = stringResource(R.string.glass_expand_browser_controls)
                GlassButton(
                    expand,
                    Modifier.align(Alignment.CenterEnd).size(browserDockHeight).graphicsLayer {
                        alpha = ((.8f - expansion) * 2.5f).coerceIn(0f, 1f)
                    }.semantics { if (collapsed) contentDescription = label },
                    enabled = collapsed
                ) {
                    DinoGlyph(Glyph.Menu, MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
}
