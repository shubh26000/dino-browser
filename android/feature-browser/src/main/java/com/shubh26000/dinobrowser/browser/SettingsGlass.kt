package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.LocalDinoPalette

@Composable
internal fun BrowserGlassScene(modifier: Modifier, highContrast: Boolean, engine: GlassEngine? = null, settings: Boolean = false, content: @Composable BoxScope.() -> Unit) {
    val quality = LocalGlassQuality.current
    CompositionLocalProvider(LocalGlassQuality provides if (highContrast) quality.copy(tier = GlassTier.Solid) else quality) {
        val palette = LocalDinoPalette.current
        val base = Color(palette.background)
        val glass = LocalGlassQuality.current.tier != GlassTier.Solid
        Box(modifier.background(base)) {
            if (glass) {
                val source = engine?.source(Modifier.matchParentSize()) ?: Modifier.matchParentSize()
                val accent = Color(palette.accent)
                val strength = if (palette.light) .23f else .38f
                if (settings) {
                    Box(source.background(base).settingsLight(accent, palette.light))
                } else {
                    Box(
                        source.drawWithCache {
                            val extent = size.maxDimension.coerceAtLeast(1f)
                            val upperGlow = Brush.radialGradient(
                                listOf(accent.copy(alpha = strength), Color.Transparent),
                                center = Offset(size.width * .94f, size.height * .13f),
                                radius = extent * .58f
                            )
                            val lowerGlow = Brush.radialGradient(
                                listOf(lerp(accent, Color(0xff6b8ddc), .48f).copy(alpha = strength * .86f), Color.Transparent),
                                center = Offset(size.width * .02f, size.height * .69f),
                                radius = extent * .46f
                            )
                            onDrawBehind {
                                drawRect(upperGlow)
                                drawRect(lowerGlow)
                            }
                        }
                    )
                }
            }
            content()
        }
    }
}

@Composable
internal fun SettingsGlassPanel(
    modifier: Modifier = Modifier,
    shape: Shape = GlassTokens.sheet,
    engine: GlassEngine? = null,
    content: @Composable BoxScope.() -> Unit
) {
    GlassSurface(
        modifier = modifier,
        shape = shape,
        engine = engine,
        variant = GlassVariant.Clear,
        tint = Color(LocalDinoPalette.current.surface),
        rimStrength = if (LocalDinoPalette.current.light) .65f else .5f,
        shadowElevation = 0.dp,
        content = content
    )
}

// Only the fixed search lens needs a live backdrop. The scrolling cards share
// this soft light field without allocating a separate blur layer per section.
private fun Modifier.settingsLight(accent: Color, light: Boolean) = drawWithCache {
    val span = size.maxDimension.coerceAtLeast(1f)
    val mint = lerp(accent, Color(0xff17c7b3), .58f)
    val blue = lerp(accent, Color(0xff4f7bff), .84f)
    val strength = if (light) .32f else .51f
    fun glow(color: Color, x: Float, y: Float, radius: Float) = Brush.radialGradient(
        listOf(color.copy(alpha = strength), color.copy(alpha = 0f)),
        Offset(x * size.width, y * size.height),
        radius * span
    )
    val top = glow(mint, .94f, .13f, .45f)
    val side = glow(blue, -.1f, .53f, .43f)
    val foot = glow(accent, 1.08f, .94f, .36f)
    onDrawBehind {
        drawRect(top)
        drawRect(side)
        drawRect(foot)
    }
}

// The ribbons stay fixed behind the lens so the user can see the change in
// refraction without sampling a webpage or starting a looping animation.
internal fun Modifier.glassSwatch(accent: Color) = drawWithCache {
    val w = size.width
    val h = size.height
    val sky = Brush.linearGradient(listOf(Color(0xff222754), Color(0xff267395), accent))
    val silk = Brush.horizontalGradient(listOf(accent, Color(0xff9aa1ff), Color(0xff493289)))
    val wave = Path().apply {
        moveTo(0f, h * .3f)
        cubicTo(.35f * w, 1.4f * h, .67f * w, -.45f * h, w, .43f * h)
        lineTo(w, h)
        lineTo(0f, h)
        close()
    }
    onDrawBehind {
        drawRect(sky)
        drawCircle(Color(0xff85ffdf), h * .39f, Offset(.22f * w, .4f * h))
        drawPath(wave, silk)
    }
}
