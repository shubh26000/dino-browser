package com.shubh26000.dinobrowser.browser

import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class Preview20Test {
    @Test fun prefersHighRefreshAtExistingResolution() {
        assertEquals(119.88f, preferredBrowserRate(sequenceOf(60f, 90f, 119.88f, 144f)))
        assertEquals(120f, preferredBrowserRate(sequenceOf(120f, 90f)))
        assertNull(preferredBrowserRate(sequenceOf(60f)))
    }

    @Test fun scopesNetworkRulesAndExceptions() {
        val list = readFilterList(
            """
            0.0.0.0 tracker.example
            ||example.com/ads/${'$'}script,third-party
            @@||example.com/ads/help/
            @@||doubleclick.net^
            ||unsafe.example^${'$'}unsupported
            """.trimIndent().byteInputStream()
        )
        assertEquals(setOf("tracker.example"), list.hosts)
        assertEquals(3, list.rules.size)
        val policy = ShieldPolicy(true, true, true, true, false, emptySet(), list.hosts, topSite = "site.test", filters = NetworkFilters.compile(list.rules))
        fun blocked(path: String, type: String = "script") = ShieldRules.blockResource("cdn.example.com", path, type, policy)
        assertTrue(blocked("/ads/a"))
        assertFalse(blocked("/ads/help/faq"))
        assertFalse(blocked("/news"))
        assertFalse(blocked("/ads/a", "image"))
        assertFalse(ShieldRules.blockResource("example.com", "/ads/a", "script", policy.copy(topSite = "example.com")))
        assertFalse(ShieldRules.blockResource("badexample.com", "/ads/a", "script", policy))
        assertTrue(ShieldRules.blockResource("doubleclick.net", "/", "image", policy))
        assertTrue(ShieldRules.blockResource("sub.tracker.example", "/", null, policy))
        assertFalse(ShieldRules.blockResource("sub.tracker.example", "/", null, policy.copy(enabled = false)))
    }

    private fun zip(site: String, world: String = "MAIN", extra: String = "") = ByteArrayOutputStream().apply {
        ZipOutputStream(this).use { zip ->
            fun add(path: String, value: String) {
                zip.putNextEntry(ZipEntry(path))
                zip.write(value.toByteArray())
                zip.closeEntry()
            }
            add("manifest.json", """{"manifest_version":3,"name":"Dino","content_scripts":[{"matches":["$site"],"js":["site.js"],"world":"$world"}]}""")
            add("site.js", "document.title='test';")
            if (extra.isNotEmpty()) add(extra, "ignored")
        }
    }.toByteArray().inputStream()

    @Test fun limitsExtensionToOneExactSiteAndExplicitMainWorld() {
        val site = "https://example.org/*"
        assertEquals("https://example.org", parseExtension(zip(site)).origin)
        for (bad in listOf("https://*.example.org/*", "<all_urls>", "http://example.org/*", "https://other.com@example.org/*", "https://example.org/path/*")) {
            assertThrows(IllegalArgumentException::class.java) { parseExtension(zip(bad)) }
        }
        assertThrows(IllegalArgumentException::class.java) { parseExtension(zip(site, "ISOLATED")) }
        assertThrows(IllegalArgumentException::class.java) { parseExtension(zip(site, extra = "../unsafe.js")) }
    }
}
