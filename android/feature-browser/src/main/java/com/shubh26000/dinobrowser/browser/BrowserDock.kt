package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.glass.GlassBackdrop
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.Glyph

internal val browserDockHeight = 50.dp
internal val browserDockGap = 4.dp
internal val browserDockInset = 10.dp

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
    val expansion by animateFloatAsState(
        if (collapsed) 0f else 1f,
        if (quality.motion) spring(dampingRatio = .92f, stiffness = 550f) else snap(),
        label = "browser dock width"
    )
    BoxWithConstraints(Modifier.fillMaxWidth().height(browserDockHeight)) {
        val size = browserDockHeight + (maxWidth - browserDockHeight).coerceAtLeast(0.dp) * expansion.coerceIn(0f, 1f)
        val corners = 25.dp - 8.dp * expansion.coerceIn(0f, 1f)
        GlassSurface(
            Modifier.align(Alignment.CenterEnd).width(size).height(browserDockHeight),
            shape = RoundedCornerShape(corners),
            engine = engine,
            variant = variant,
            tint = tint,
            rimStrength = .52f,
            backdrop = backdrop.takeIf { collapsed && expansion <= .08f }
        ) {
            if (quality.tier != GlassTier.Solid) {
                val accent = MaterialTheme.colorScheme.primary
                Box(
                    Modifier.matchParentSize().background(
                        Brush.verticalGradient(listOf(accent.copy(alpha = .09f), Color.Transparent))
                    )
                )
            }
            if (!collapsed && (expansion >= .87f || !quality.motion)) {
                controls(Modifier.fillMaxWidth())
            } else {
                val label = stringResource(R.string.glass_expand_browser_controls)
                GlassButton(
                    expand,
                    Modifier.align(Alignment.CenterEnd).size(browserDockHeight).semantics { if (collapsed) contentDescription = label },
                    enabled = collapsed
                ) {
                    DinoGlyph(Glyph.Menu, MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
}
