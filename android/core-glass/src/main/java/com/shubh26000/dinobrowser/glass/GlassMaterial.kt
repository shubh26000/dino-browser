package com.shubh26000.dinobrowser.glass

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderState
import androidx.compose.material3.Switch
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.paint
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import com.shubh26000.dinobrowser.ui.contrastRatio
import dev.chrisbanes.haze.ExperimentalHazeApi
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.HazePerformanceMode
import dev.chrisbanes.haze.HazeSourceRetention
import dev.chrisbanes.haze.blur.HazeBlurStyle
import dev.chrisbanes.haze.blur.hazeBlur
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlin.math.roundToInt

enum class GlassTier { Refraction, Blur, Cached, Solid }
enum class GlassVariant { Regular, Clear }

object GlassTokens {
    val margin = 12.dp
    val address = 52.dp
    val toolbar = 64.dp
    val sheet = RoundedCornerShape(32.dp)
    val capsule = RoundedCornerShape(percent = 50)
    const val MEDIA_DIM = .30f
}

@Immutable
data class GlassQuality(
    val tier: GlassTier = GlassTier.Solid,
    val intensity: Int = 50,
    val privateMode: Boolean = false,
    val motion: Boolean = true,
    val reason: String? = null
)

val LocalGlassQuality = staticCompositionLocalOf { GlassQuality() }

@Immutable
data class GlassBackdrop(val image: ImageBitmap, val tone: Color)

interface GlassEngine {
    fun source(modifier: Modifier): Modifier
    fun effect(modifier: Modifier, shape: Shape, variant: GlassVariant, intensity: Int): Modifier
}

@OptIn(ExperimentalHazeApi::class)
@Composable
fun rememberGlassEngine(): GlassEngine? {
    val tier = LocalGlassQuality.current.tier
    return when (tier) {
        GlassTier.Refraction -> {
            val backdrop = rememberLayerBackdrop()
            remember(backdrop) {
                object : GlassEngine {
                    override fun source(modifier: Modifier) = modifier.layerBackdrop(backdrop)

                    override fun effect(modifier: Modifier, shape: Shape, variant: GlassVariant, intensity: Int) = modifier.drawBackdrop(backdrop = backdrop, shape = { shape }, effects = {
                        vibrancy()
                        val radius = if (variant == GlassVariant.Clear) 6 + intensity * .04f else 12 + intensity * .16f
                        blur(radius.dp.toPx())
                        lens(16.dp.toPx(), 24.dp.toPx(), chromaticAberration = true)
                    })
                }
            }
        }
        GlassTier.Blur -> {
            val haze = rememberHazeState()
            remember(haze) {
                object : GlassEngine {
                    override fun source(modifier: Modifier) = modifier.hazeSource(haze)

                    override fun effect(modifier: Modifier, shape: Shape, variant: GlassVariant, intensity: Int) = modifier.clip(shape).hazeBlur(
                        input = HazeInput.Sources(haze, retention = HazeSourceRetention.ClearWhenUnavailable),
                        style = HazeBlurStyle {
                            blurRadius((if (variant == GlassVariant.Clear) 6 + intensity * .04f else 12 + intensity * .16f).dp)
                            noiseFactor(0f)
                        },
                        performanceMode = HazePerformanceMode.Performance
                    )
                }
            }
        }
        GlassTier.Cached, GlassTier.Solid -> null
    }
}

internal data class GuardedTint(val rgb: Long, val opacity: Float, val foreground: Long)

internal fun contrastingTint(rgb: Long, requested: Float, opaque: Boolean, preferLightText: Boolean? = null): GuardedTint {
    val black = 0xff000000L
    val white = 0xffffffffL
    val lightText = preferLightText ?: (contrastRatio(rgb, white) >= contrastRatio(rgb, black))
    val foreground = if (lightText) white else black
    val worst = if (lightText) 255 else 0
    val safeEnd = if (lightText) black else white
    val corrected = if (contrastRatio(rgb, foreground) >= 4.55) rgb else safeEnd
    fun blends(alpha: Float): Long {
        fun channel(shift: Int) = (((corrected shr shift and 255).toInt() * alpha + worst * (1f - alpha)).roundToInt().toLong() shl shift)
        return 0xff000000L or channel(16) or channel(8) or channel(0)
    }
    var low = if (opaque) 1f else requested.coerceIn(0f, 1f)
    var high = 1f
    if (contrastRatio(blends(low), foreground) >= 4.55) high = low
    repeat(9) {
        val middle = (low + high) * .5f
        if (contrastRatio(blends(middle), foreground) >= 4.55) high = middle else low = middle
    }
    return GuardedTint(corrected, high, foreground)
}

@Composable
fun GlassSurface(
    modifier: Modifier = Modifier,
    shape: Shape = GlassTokens.capsule,
    variant: GlassVariant = GlassVariant.Regular,
    engine: GlassEngine? = null,
    tint: Color = Color.Unspecified,
    backdrop: GlassBackdrop? = null,
    rimStrength: Float = 1f,
    content: @Composable BoxScope.() -> Unit
) {
    val quality = LocalGlassQuality.current
    val palette = LocalDinoPalette.current
    val requested = if (quality.privateMode) GlassVariant.Regular else variant
    val sample = backdrop.takeUnless { quality.privateMode || quality.tier == GlassTier.Solid || engine != null }
    val original = when {
        quality.privateMode -> Color(palette.surface)
        tint != Color.Unspecified -> tint
        requested == GlassVariant.Clear -> Color(0xff121216)
        else -> Color(palette.surface)
    }
    val base = sample?.let { lerp(original, it.tone, .20f) } ?: original
    val opacity = when (requested) {
        GlassVariant.Clear -> .18f + quality.intensity * .0067f
        GlassVariant.Regular -> .36f + quality.intensity * .0049f
    }
    val material = remember(base, original, opacity, engine, sample, quality) {
        val baseRgb = base.toArgb().toLong() and 0xffffffffL
        val textTone = original.toArgb().toLong() and 0xffffffffL
        contrastingTint(
            baseRgb,
            opacity,
            (engine == null && sample == null && requested == GlassVariant.Regular) || quality.tier == GlassTier.Solid,
            preferLightText = sample?.let { contrastRatio(textTone, 0xffffffffL) >= contrastRatio(textTone, 0xff000000L) }
        )
    }
    val text = Color(material.foreground)
    val scheme = MaterialTheme.colorScheme
    val rim = remember(text, rimStrength) {
        Brush.linearGradient(listOf(Color.White.copy(alpha = .44f * rimStrength), text.copy(alpha = .12f * rimStrength), text.copy(alpha = .26f * rimStrength)))
    }
    val optics = engine?.effect(Modifier, shape, requested, quality.intensity) ?: Modifier
    val frosted = sample?.let {
        val painter = remember(it.image) { BitmapPainter(it.image) }
        Modifier.testTag("sampled-glass").paint(painter, sizeToIntrinsics = false, contentScale = ContentScale.Crop)
    } ?: Modifier
    val tintOpacity by animateFloatAsState(
        material.opacity,
        tween(if (quality.motion && sample != null) 150 else 0),
        label = "glass tint"
    )
    CompositionLocalProvider(LocalContentColor provides text) {
        MaterialTheme(colorScheme = scheme.copy(onSurface = text, onSurfaceVariant = text, onBackground = text)) {
            Box(
                modifier.shadow(5.dp, shape, clip = false).clip(shape).then(optics).then(frosted)
                    .background(Color(material.rgb).copy(alpha = tintOpacity.coerceAtLeast(material.opacity)), shape)
                    .border(1.dp, rim, shape),
                content = content
            )
        }
    }
}

@Composable
fun GlassButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable BoxScope.() -> Unit
) {
    val quality = LocalGlassQuality.current
    val press = remember { MutableInteractionSource() }
    val pressed by press.collectIsPressedAsState()
    val flex by animateFloatAsState(if (pressed && quality.motion) 1.035f else 1f, spring(.6f, 550f), label = "glass press")
    Box(
        modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp).graphicsLayer {
            scaleX = flex
            scaleY = flex
        }
            .clip(GlassTokens.capsule)
            .background(LocalContentColor.current.copy(alpha = if (pressed) .12f else 0f))
            .clickable(interactionSource = press, indication = null, enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp),
        contentAlignment = Alignment.Center,
        content = content
    )
}

@Composable
fun GlassToggle(value: Boolean, change: ((Boolean) -> Unit)?, enabled: Boolean = true) {
    Switch(checked = value, onCheckedChange = change, enabled = enabled)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GlassSlider(
    value: Float,
    change: (Float) -> Unit,
    modifier: Modifier = Modifier,
    range: ClosedFloatingPointRange<Float> = 0f..100f,
    steps: Int = 0,
    finish: (() -> Unit)? = null
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val dragged by interaction.collectIsDraggedAsState()
    val motion = LocalGlassQuality.current.motion
    val flex by animateFloatAsState(
        if (motion && (pressed || dragged)) 1.16f else 1f,
        spring(.7f, 600f),
        label = "slider lens"
    )
    val colors = MaterialTheme.colorScheme
    val state = remember(range, steps) { SliderState(value, steps, range) }
    state.value = value
    Slider(
        state = state,
        onValueChange = change,
        modifier = modifier.heightIn(min = 48.dp),
        onValueChangeFinished = finish,
        interactionSource = interaction,
        thumb = {
            Box(
                Modifier.size(20.dp).graphicsLayer {
                    scaleX = flex
                    scaleY = flex
                }.shadow(3.dp, GlassTokens.capsule)
                    .background(colors.primary, GlassTokens.capsule)
                    .border(1.dp, Brush.linearGradient(listOf(Color.White.copy(alpha = .75f), colors.onPrimary.copy(alpha = .3f))), GlassTokens.capsule)
            )
        }
    )
}
