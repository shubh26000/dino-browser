package com.shubh26000.dinobrowser.glass

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.ui.DinoTheme
import com.shubh26000.dinobrowser.ui.contrastRatio
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class GlassScreenshotTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun capturedPixelsMeetContrastAcrossThemesAndTiers() {
        val theme = mutableStateOf(BrowserTheme.Light)
        val quality = mutableStateOf(GlassQuality())
        val foreground = AtomicReference(Color.Transparent)
        compose.setContent {
            DinoTheme(theme.value, quality.value.privateMode) {
                CompositionLocalProvider(LocalGlassQuality provides quality.value) {
                    val engine = rememberGlassEngine()
                    Box(Modifier.size(width = 280.dp, height = 100.dp), contentAlignment = Alignment.Center) {
                        val source = Modifier.matchParentSize()
                        Row(engine?.source(source) ?: source) {
                            listOf(Color.White, Color.Black, Color.Gray, Color.Red, Color.Blue, Color.White, Color.Black).forEach { color ->
                                Box(Modifier.weight(1f).height(100.dp).background(color))
                            }
                        }
                        GlassSurface(Modifier.size(width = 270.dp, height = 64.dp).testTag("sample"), engine = engine) {
                            val text = MaterialTheme.colorScheme.onSurface
                            SideEffect { foreground.set(text) }
                        }
                    }
                }
            }
        }
        val modes = listOf(BrowserTheme.Light to false, BrowserTheme.Dark to false, BrowserTheme.Dino to true)
        for ((scheme, privateMode) in modes) {
            for (tier in GlassTier.entries.filter { it != GlassTier.Refraction || android.os.Build.VERSION.SDK_INT >= 33 }) {
                compose.runOnIdle {
                    theme.value = scheme
                    quality.value = GlassQuality(tier, intensity = 0, privateMode = privateMode, motion = false)
                }
                val surface = compose.onNodeWithTag("sample")
                val capture = try {
                    surface.captureToImage()
                } catch (_: ComposeTimeoutException) {
                    // Compose's forced redraw can time out on a loaded emulator.
                    compose.waitForIdle()
                    surface.captureToImage()
                }
                val pixels = capture.toPixelMap()
                val fg = foreground.get().toArgb().toLong() and 0xffffffffL
                for (fraction in listOf(.11f, .24f, .37f, .5f, .63f, .76f, .89f)) {
                    val pixel = pixels[(pixels.width * fraction).toInt(), pixels.height / 2].toArgb().toLong() and 0xffffffffL
                    val contrast = contrastRatio(fg, pixel)
                    assertTrue("$scheme/$privateMode/$tier at $fraction = $contrast", contrast >= 4.5)
                }
            }
        }
    }
}
