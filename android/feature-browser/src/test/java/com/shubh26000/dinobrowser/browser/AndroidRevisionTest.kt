package com.shubh26000.dinobrowser.browser

import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.SoundOutput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidRevisionTest {
    @Test
    fun presetImportsNeverEvictExistingCurves() {
        val full = (1..24).associate { "Curve $it" to List(10) { 1 } }
        validatePresetImport(full, full)
        assertThrows(IllegalArgumentException::class.java) { validatePresetImport(full, mapOf("Extra" to List(10) { 0 })) }
        assertThrows(IllegalArgumentException::class.java) { validatePresetImport(full, mapOf("Curve 1" to List(10) { 0 })) }
    }

    @Test
    fun hostImportAndExceptionsMatchByDomainBoundary() {
        val hosts = parseHosts(
            """# fixture
            0.0.0.0 ads.fixture.test blocked.fixture.test # local list
            127.0.0.1 localhost
            https://example.com/path
            ADS.FIXTURE.TEST.
            """.trimIndent().byteInputStream()
        )
        assertEquals(setOf("ads.fixture.test", "blocked.fixture.test"), hosts)
        val p = Preferences(customHosts = hosts)
        val policy = ShieldPolicy.resolve(p)
        assertTrue(ShieldRules.block("sub.ads.fixture.test", policy))
        assertFalse(ShieldRules.block("notads.fixture.test", policy))
        assertFalse(ShieldRules.block("ads.fixture.test", ShieldPolicy.resolve(p, SitePreferences(allowedDomains = setOf("ads.fixture.test")))))
        assertFalse(ShieldRules.block("ads.fixture.test", ShieldPolicy.resolve(p.copy(customHostsEnabled = false))))
    }

    @Test
    fun gestureClassifierRejectsShortAndVerticalMotion() {
        assertEquals(0, historyDirection(15f, 0f, 72f, false))
        assertEquals(0, historyDirection(110f, 100f, 72f, false))
        assertEquals(-1, historyDirection(100f, 10f, 72f, false))
        assertEquals(1, historyDirection(100f, 10f, 72f, true))
    }

    @Test
    fun mediaAndDownloadCredentialsRespectSchemeHostAndPort() {
        assertTrue(matchesSecureOrigin("https://a.test", "https://a.test/video"))
        assertFalse(matchesSecureOrigin("http://a.test", "http://a.test/video"))
        assertFalse(matchesSecureOrigin("https://a.test:8443", "https://a.test/video"))
        assertTrue(sameDownloadOrigin("https://a.test/index", "https://a.test/file"))
        assertFalse(sameDownloadOrigin("https://a.test/index", "https://b.test/file"))
        assertFalse(sameDownloadOrigin("https://a.test/index", "http://a.test/file"))
    }

    @Test
    fun customPresetImportValidatesTenBoundedBands() {
        val bands = "0,1,2,3,4,5,6,-1,-2,0"
        assertEquals(10, decodePresets("""{"version":1,"presets":{"Night":[$bands]}}""").getValue("Night").size)
        assertThrows(IllegalArgumentException::class.java) {
            decodePresets("""{"version":1,"presets":{"Night":[$bands,0]}}""")
        }
        assertNotEquals(outputCurve(SoundOutput.Speakers), outputCurve(SoundOutput.Headphones))
    }
}
