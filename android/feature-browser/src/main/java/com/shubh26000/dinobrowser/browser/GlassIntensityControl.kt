package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import kotlin.math.roundToInt

@Composable
internal fun GlassIntensityControl(
    preferences: Preferences,
    change: ((Preferences) -> Preferences) -> Unit,
    modifier: Modifier = Modifier,
    showTitle: Boolean = false
) {
    var value by remember(preferences.glassIntensity) { mutableFloatStateOf(preferences.glassIntensity.toFloat()) }
    val intensity = value.roundToInt()
    val quality = LocalGlassQuality.current
    val shape = RoundedCornerShape(16.dp)
    val label = stringResource(R.string.glass_intensity)
    Column(modifier.fillMaxWidth()) {
        if (showTitle) Text(label, style = MaterialTheme.typography.titleSmall)
        val colors = MaterialTheme.colorScheme
        Box(
            Modifier.fillMaxWidth().padding(top = 6.dp)
                .background(Brush.horizontalGradient(listOf(colors.primaryContainer, colors.primary, colors.tertiaryContainer)), shape)
                .padding(6.dp)
        ) {
            // Preview tint independently of the live rendering tier so a drag never restyles the whole window.
            CompositionLocalProvider(
                LocalGlassQuality provides quality.copy(intensity = intensity, tier = GlassTier.Cached, privateMode = false)
            ) {
                GlassSurface(Modifier.fillMaxWidth(), shape, variant = GlassVariant.Clear, tint = Color(0xff17232c)) {
                    Text("Glass preview · $intensity%", Modifier.align(Alignment.Center).padding(9.dp))
                }
            }
        }
        GlassSlider(value, { value = it }, Modifier.fillMaxWidth().testTag("glass-intensity-slider").semantics { contentDescription = label }, finish = {
            val selected = value.roundToInt()
            if (selected != preferences.glassIntensity) change { it.copy(glassIntensity = selected) }
        })
        if (quality.tier == GlassTier.Solid) {
            Text(
                if (preferences.reduceGlass) {
                    "Turn off Reduce glass to apply this to browser controls."
                } else {
                    "Browser controls are currently using solid surfaces."
                },
                style = MaterialTheme.typography.bodySmall
            )
        }
    }
}
