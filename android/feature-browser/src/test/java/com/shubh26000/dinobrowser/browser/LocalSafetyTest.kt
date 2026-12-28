package com.shubh26000.dinobrowser.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalSafetyTest {
    @Test fun warnsAboutDeceptiveHostsAndEmbeddedCredentials() {
        listOf("accounts.google.com.example.org", "раypal.com", "g00gle.com", "google.com@site.example").forEach {
            assertTrue(it, LocalSafety.misleading("https://$it/"))
        }
        listOf("https://www.google.com", "https://example.org/?q=github.com", "https://github.com/login").forEach {
            assertFalse(it, LocalSafety.misleading(it))
        }
    }

    @Test fun riskySoftwareAndInvisibleCharactersAreFlagged() {
        assertTrue(riskyFile("invoice.pdf.iso", null))
        assertTrue(riskyFile("photo\u200b.png", null))
        assertFalse(riskyFile("family.jpg", "image/jpeg"))
    }

    @Test fun removesAdditionalTrackersWithoutBreakingSignedLinks() {
        val policy = ShieldPolicy.resolve(com.shubh26000.dinobrowser.data.Preferences())
        assertEquals("https://example.org/?item=1", ShieldRules.navigate("https://example.org/?item=1&ttclid=2", policy).url)
        val signed = "https://example.org/?item=1&ttclid=2&sig=a"
        assertEquals(signed, ShieldRules.navigate(signed, policy).url)
    }
}
