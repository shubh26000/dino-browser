package com.shubh26000.dinobrowser.glass

import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.ui.DinoPalettes
import com.shubh26000.dinobrowser.ui.contrastRatio
import kotlin.math.roundToInt
import org.junit.Assert.assertTrue
import org.junit.Test

class GlassContrastTest {
    @Test
    fun everyThemeAndTierMeetsTheTextContrastFloor() {
        val surfaces = BrowserTheme.entries.map { DinoPalettes.resolve(it).surface } +
            listOf(DinoPalettes.privateMode.surface, 0xff121216L, 0xffffffffL, 0xff767676L, 0xffff0000L, 0xff0000ffL)
        val backdrops = listOf(0xff000000L, 0xffffffffL, 0xff808080L, 0xff0000ffL, 0xffff0000L) +
            (0..255 step 7).map { 0xff000000L or (it.toLong() shl 16) or ((255L - it) shl 8) or ((it * 37L) and 255L) }
        for (surface in surfaces) {
            for (tier in GlassTier.entries) {
                for (requested in listOf(.18f, .36f, .5f, .85f)) {
                    val tint = contrastingTint(surface, requested, tier == GlassTier.Solid)
                    for (background in backdrops) {
                        fun blend(shift: Int): Long {
                            val front = (tint.rgb shr shift and 255).toInt()
                            val back = (background shr shift and 255).toInt()
                            return (front * tint.opacity + back * (1f - tint.opacity)).roundToInt().toLong() shl shift
                        }
                        val pixel = 0xff000000L or blend(16) or blend(8) or blend(0)
                        assertTrue("$surface $tier $requested over $background", contrastRatio(pixel, tint.foreground) >= 4.5)
                    }
                }
            }
        }
    }

    @Test
    fun intensityChangesAcrossTheWholeRangeWithoutWeakeningTheContrastFloor() {
        for (base in listOf(0xff182522L, 0xfffcfefbL, 0xff211f36L)) {
            val floor = contrastingTint(base, 0f, false).opacity
            for (variant in GlassVariant.entries) {
                val values = (0..100).map { glassOpacity(floor, variant, it) }
                assertTrue(values.first() >= floor && values.last() <= 1f)
                assertTrue(values.zipWithNext().all { (a, b) -> b > a })
                assertTrue(glassOpacity(1f, variant, 0) == 1f)
            }
        }
    }
}
