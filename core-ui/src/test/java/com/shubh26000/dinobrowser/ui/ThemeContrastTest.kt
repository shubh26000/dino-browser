package com.shubh26000.dinobrowser.ui

import com.shubh26000.dinobrowser.data.BrowserTheme
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeContrastTest {
    @Test
    fun allThemesAndPrivateChromeMeetContrastTargets() {
        val themes = BrowserTheme.entries.map { it.title to DinoPalettes.resolve(it) } +
            listOf("System light" to DinoPalettes.resolve(BrowserTheme.System, false), "Private" to DinoPalettes.privateMode)
        themes.forEach { (name, palette) ->
            for (surface in listOf(palette.background, palette.surface, palette.raised)) {
                verify(name, "text", palette.text, surface, 4.5)
                verify(name, "muted", palette.muted, surface, 4.5)
                verify(name, "accent", palette.accent, surface, 4.5)
                verify(name, "outline", palette.outline, surface, 3.0)
            }
            verify(name, "button label", palette.onAccent, palette.accent, 4.5)
        }
    }

    private fun verify(name: String, token: String, ink: Long, background: Long, minimum: Double) {
        val actual = contrastRatio(ink, background)
        assertTrue("$name $token contrast was $actual, below $minimum", actual >= minimum)
    }
}
