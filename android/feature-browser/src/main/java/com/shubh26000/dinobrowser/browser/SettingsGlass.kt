package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.lerp
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.glass.rememberGlassEngine
import com.shubh26000.dinobrowser.ui.LocalDinoPalette

private val LocalSettingsGlassEngine = staticCompositionLocalOf<GlassEngine?> { null }

@Composable
internal fun SettingsGlassScene(modifier: Modifier, highContrast: Boolean, content: @Composable BoxScope.() -> Unit) {
    val quality = LocalGlassQuality.current
    CompositionLocalProvider(LocalGlassQuality provides if (highContrast) quality.copy(tier = GlassTier.Solid) else quality) {
        val palette = LocalDinoPalette.current
        val base = Color(palette.background)
        val engine = rememberGlassEngine()
        val glass = LocalGlassQuality.current.tier != GlassTier.Solid
        Box(modifier.background(base)) {
            if (glass) {
                val source = Modifier.matchParentSize()
                val accent = Color(palette.accent)
                val strength = if (palette.light) .23f else .38f
                Box(
                    (engine?.source(source) ?: source).drawWithCache {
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
                        val fold = Brush.linearGradient(
                            0f to Color.Transparent,
                            .44f to Color.Transparent,
                            .53f to accent.copy(alpha = strength * .36f),
                            .64f to Color.Transparent,
                            1f to Color.Transparent,
                            start = Offset(size.width, 0f),
                            end = Offset(0f, size.height)
                        )
                        onDrawBehind {
                            drawRect(base)
                            drawRect(upperGlow)
                            drawRect(lowerGlow)
                            drawRect(fold)
                        }
                    }
                )
            }
            CompositionLocalProvider(LocalSettingsGlassEngine provides engine) {
                content()
            }
        }
    }
}

@Composable
internal fun SettingsGlassPanel(
    modifier: Modifier = Modifier,
    shape: Shape = GlassTokens.sheet,
    optical: Boolean = true,
    content: @Composable BoxScope.() -> Unit
) {
    GlassSurface(
        modifier = modifier,
        shape = shape,
        variant = GlassVariant.Clear,
        tint = Color(LocalDinoPalette.current.surface),
        engine = if (optical) LocalSettingsGlassEngine.current else null,
        rimStrength = .76f,
        content = content
    )
}
