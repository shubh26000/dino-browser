package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassDialog
import com.shubh26000.dinobrowser.glass.GlassQuality
import com.shubh26000.dinobrowser.glass.GlassSearch
import com.shubh26000.dinobrowser.glass.GlassSegmented
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassToggle
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.glass.ScrollEdgeEffect
import com.shubh26000.dinobrowser.glass.rememberGlassEngine
import com.shubh26000.dinobrowser.ui.DinoTheme

@Composable
internal fun GlassCatalog(preferences: Preferences, close: () -> Unit) {
    val systemQuality = LocalGlassQuality.current
    var tier by remember { mutableStateOf(systemQuality.tier) }
    var intensity by remember { mutableStateOf(preferences.glassIntensity.toFloat()) }
    var backdrop by remember { mutableStateOf("Photo") }
    var theme by remember { mutableStateOf("Dino") }
    var large by remember { mutableStateOf(false) }
    var rtl by remember { mutableStateOf(false) }
    var dialog by remember { mutableStateOf(false) }
    var enabled by remember { mutableStateOf(true) }
    var selection by remember { mutableStateOf(0) }
    val baseDensity = LocalDensity.current
    val quality = GlassQuality(maxOf(systemQuality.tier, tier), intensity.toInt(), theme == "Private", systemQuality.motion)
    OverlaySurface("Glass catalog", preferences, Detent.Full, {}, close) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            CatalogChoices(GlassTier.entries.map { it.name }, tier.name, { next -> tier = GlassTier.valueOf(next) })
            CatalogChoices(listOf("Dino", "Light", "Dark", "Private"), theme, { theme = it })
            CatalogChoices(listOf("Photo", "White", "Black", "Gray", "Red", "Blue", "Checker", "Noise"), backdrop, { backdrop = it })
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(large, { large = !large }, { Text("200% text") })
                FilterChip(rtl, { rtl = !rtl }, { Text("RTL") })
            }
            Text("Glass intensity · ${intensity.toInt()}%")
            GlassSlider(intensity, { intensity = it }, Modifier.fillMaxWidth())
            CompositionLocalProvider(
                LocalGlassQuality provides quality,
                LocalDensity provides Density(baseDensity.density, if (large) 2f else baseDensity.fontScale),
                LocalLayoutDirection provides if (rtl) LayoutDirection.Rtl else LocalLayoutDirection.current
            ) {
                DinoTheme(
                    if (theme == "Light") {
                        BrowserTheme.Light
                    } else if (theme == "Dark") {
                        BrowserTheme.Dark
                    } else {
                        BrowserTheme.Dino
                    },
                    theme == "Private"
                ) {
                    val engine = rememberGlassEngine()
                    val clear = backdrop == "Photo" && !quality.privateMode
                    Box(Modifier.fillMaxWidth().height(if (large) 320.dp else 246.dp)) {
                        val source = Modifier.matchParentSize()
                        Box(engine?.source(source) ?: source) {
                            val colors = mapOf("White" to Color.White, "Black" to Color.Black, "Gray" to Color.Gray, "Red" to Color.Red, "Blue" to Color.Blue)
                            val solid = colors[backdrop]
                            when {
                                backdrop == "Photo" -> {
                                    wallpaperImage(StartWallpaper.AlpineLake)?.let {
                                        Image(painterResource(it), null, Modifier.matchParentSize(), contentScale = ContentScale.Crop)
                                    }
                                    Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = GlassTokens.MEDIA_DIM)))
                                }
                                solid != null -> Box(Modifier.matchParentSize().background(solid))
                                else -> Canvas(Modifier.matchParentSize()) {
                                    val span = if (backdrop == "Noise") 5.dp.toPx() else 24.dp.toPx()
                                    val countX = (size.width / span).toInt() + 1
                                    val countY = (size.height / span).toInt() + 1
                                    for (x in 0 until countX) {
                                        for (y in 0 until countY) {
                                            val intensityValue = if (backdrop == "Noise") ((x * 283 xor y * 163) and 255) / 255f else ((x + y) % 2).toFloat()
                                            drawRect(Color(intensityValue, intensityValue, intensityValue), androidx.compose.ui.geometry.Offset(x * span, y * span), androidx.compose.ui.geometry.Size(span, span))
                                        }
                                    }
                                }
                            }
                        }
                        Column(Modifier.align(Alignment.Center).padding(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            GlassSearch("Search or enter address", { dialog = true }, Modifier.fillMaxWidth(), engine, if (clear) GlassVariant.Clear else GlassVariant.Regular)
                            GlassSegmented(listOf("Regular", "Private"), selection, { selection = it }, Modifier.fillMaxWidth(), engine)
                            GlassSurface(Modifier.fillMaxWidth(), shape = GlassTokens.sheet, engine = engine) {
                                Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                    GlassButton({ dialog = true }, Modifier.weight(1f)) { Text("Open dialog") }
                                    GlassToggle(enabled, { enabled = it })
                                }
                            }
                        }
                        ScrollEdgeEffect(top = true, modifier = Modifier.align(Alignment.TopCenter))
                    }
                    if (dialog) {
                        GlassDialog({ dialog = false }, "Dino Glass", { Text("Dialog content uses the same contrast guard as the toolbar.") }) {
                            TextButton(onClick = { dialog = false }) { Text("Done") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CatalogChoices(values: List<String>, selected: String, select: (String) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        values.forEach { value -> FilterChip(selected == value, { select(value) }, { Text(value) }) }
    }
}
