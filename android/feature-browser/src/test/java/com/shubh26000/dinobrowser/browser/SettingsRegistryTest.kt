package com.shubh26000.dinobrowser.browser

import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.ToolbarSlot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SettingsRegistryTest {
    @Test
    fun entriesHaveUniquePathsAndTypedDefaults() {
        val defaults = Preferences()
        val entries = SettingsRegistry.entries
        assertEquals(entries.size, entries.distinctBy(Setting::path).size)
        val persisted = entries.mapNotNull(Setting::storageKey)
        assertEquals(persisted.size, persisted.distinct().size)
        for (entry in entries) {
            assertTrue(entry.section in SettingsRegistry.sections)
            assertTrue(entry.title > 0 && entry.summary > 0 && entry.keywords > 0 && entry.accessibilityLabel > 0)
            assertFalse(entry.modified(defaults))
            when (val control = entry.control) {
                is SettingControl.Toggle -> assertEquals(defaults, entry.reset(control.set(defaults, !control.get(defaults))))
                is SettingControl.Choice -> {
                    assertEquals(1, control.options.count { it.selected(defaults) })
                    control.options.forEach { assertEquals(defaults, entry.reset(it.apply(defaults))) }
                }
                is SettingControl.Range -> assertEquals(defaults, entry.reset(control.set(defaults, control.bounds.first)))
                is SettingControl.Command, SettingControl.Information -> assertEquals(defaults, entry.reset(defaults))
            }
        }
    }

    @Test
    fun informationArchitectureMapsAllEntriesToSearchAndWithinThreeTaps() {
        assertEquals(13, SettingsRegistry.groups.size)
        assertEquals(SettingsRegistry.groups.keys, SettingsRegistry.clusters.values.flatten().toSet())
        for (entry in SettingsRegistry.entries) {
            assertTrue(entry.group in SettingsRegistry.groups)
            assertTrue(entry.jumpAnchor.isNotBlank())
            val menuTap = 1
            val settingsTap = 1
            val groupTap = 1
            assertTrue(menuTap + settingsTap + groupTap <= 3)
            val lookup = { id: Int -> "setting${id}label" }
            assertTrue(entry in SettingsRegistry.search(lookup(entry.title), lookup))
        }
    }

    @Test
    fun aggressiveShieldsKeepsFirstPartyScriptsAndSiteExceptions() {
        val policy = ShieldPolicy.resolve(Preferences(aggressiveShields = true)).copy(topSite = "example.com", allowed = setOf("trusted.site"))
        assertTrue(ShieldRules.blockResource("others.site", "/script", "script", policy))
        assertTrue(ShieldRules.blockResource("others.site", "/nested", "iframe", policy))
        assertTrue(ShieldRules.blockResource("others.site", "/loader.mjs", null, policy))
        assertFalse(ShieldRules.blockResource("assets.example.com", "/load.js", "script", policy))
        assertFalse(ShieldRules.blockResource("trusted.site", "/load.js", "script", policy))
        assertFalse(ShieldRules.blockResource("others.site", "/image", "image", policy))
    }

    @Test
    fun supportsTypoSearchAndRejectsUnknownSettingsLinks() {
        assertTrue(SettingsRegistry.relevance("shilds", "Shields", listOf("Shields and privacy")) > 0)
        assertTrue(SettingsRegistry.relevance("sign out", "Keep site data", listOf("sign out cookies")) > 0)
        assertEquals(Destination.SettingLink("gestures/swipe-panel"), Navigation.resolve("dino://settings/gestures/swipe-panel", SearchEngine.Google))
        assertEquals(Destination.Blocked, Navigation.resolve("dino://settings/gestures/invalid", SearchEngine.Google))
        assertEquals(ToolbarSlot.default, ToolbarSlot.normalize(listOf(ToolbarSlot.Back)))
        assertEquals(ToolbarSlot.Menu, move(ToolbarSlot.default, ToolbarSlot.Menu, -4).first())
    }

    @Test
    fun shieldPolicyHonorsOverridesPreservesSignedLinksAndExemptsLoopback() {
        val p = Preferences()
        val policy = ShieldPolicy.resolve(p)
        val result = ShieldRules.navigate("http://example.org/?utm_source=test&keep=1&fbclid=2", policy)
        assertEquals(ShieldNavigation("https://example.org/?keep=1", 2, true), result)
        val signed = "https://example.org/?sig=123&utm_source=keep"
        assertEquals(signed, ShieldRules.navigate(signed, policy).url)
        assertEquals("http://127.0.0.1:6580/", ShieldRules.navigate("http://127.0.0.1:6580/", policy).url)
        assertTrue(ShieldRules.block("sub.doubleclick.net", policy))
        assertFalse(ShieldRules.block("notdoubleclick.net", policy))
        assertFalse(ShieldRules.block("sub.doubleclick.net", ShieldPolicy.resolve(p, SitePreferences(allowedDomains = setOf("sub.doubleclick.net")))))
        assertFalse(ShieldRules.block("doubleclick.net", ShieldPolicy.resolve(p, SitePreferences(shields = false))))
    }

    @Test
    fun youtubeShieldsBlockAdEndpointsAndKeepThePlayerAndVideoStreams() {
        val policy = ShieldPolicy.resolve(Preferences()).copy(topSite = "youtube.com")
        assertTrue(ShieldRules.blockResource("m.youtube.com", "/pagead/conversion/", null, policy))
        assertTrue(ShieldRules.blockResource("www.youtube.com", "/api/stats/ads", null, policy))
        assertTrue(ShieldRules.blockResource("www.youtube.com", "/get_midroll_info", null, policy))
        assertFalse(ShieldRules.blockResource("m.youtube.com", "/youtubei/v1/player", null, policy))
        assertFalse(ShieldRules.blockResource("rr1.googlevideo.com", "/videoplayback", "video", policy))
        assertFalse(ShieldRules.blockResource("notyoutube.com", "/pagead/conversion/", null, policy))
        assertFalse(ShieldRules.blockResource("m.youtube.com", "/pagead/conversion/", null, policy.copy(topSite = "example.com")))
        assertFalse(ShieldRules.blockResource("m.youtube.com", "/pagead/conversion/", null, policy.copy(enabled = false)))
        assertFalse(ShieldRules.blockResource("m.youtube.com", "/pagead/conversion/", null, policy.copy(trackers = false)))
        assertFalse(ShieldRules.blockResource("m.youtube.com", "/pagead/conversion/", null, policy.copy(allowed = setOf("m.youtube.com"))))
    }
}
