package com.shubh26000.dinobrowser.data

import java.io.File
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class BrowserDataCodecTest {
    @org.junit.Test
    fun revisionPreferencesAndTabOrderRoundTrip() {
        val preferences = Preferences(
            wallpaper = StartWallpaper.Waterfall,
            soundOutput = SoundOutput.Headphones,
            soundUseRoute = true,
            gestureDistance = 94,
            customHosts = setOf("ads.fixture.test"),
            customPresets = mapOf("Focus" to List(10) { 2 }),
            askForMedia = true
        )
        val data = BrowserData(
            preferences = preferences,
            session = SavedSession(
                "second",
                listOf(
                    SavedTab("first", "https://example.com", "First", false, 1, "Research"),
                    SavedTab("second", null, "Start page", true, 2, "Research")
                )
            )
        )
        org.junit.Assert.assertEquals(data, BrowserDataCodec.decode(BrowserDataCodec.encode(data)))
    }

    @get:Rule val folder = TemporaryFolder()

    @Test
    fun glassSettingsRoundTripAndExistingBottomBarMigrates() {
        val prefs = Preferences(
            glassIntensity = 83,
            reduceGlass = true,
            hiddenMenuActions = setOf("panel_save"),
            pinnedMenuActions = listOf("panel_history", "panel_settings"),
            smartMenuOrder = true,
            menuActionCounts = mapOf("panel_history" to 10),
            hiddenQuickSettings = setOf("popups"),
            sites = mapOf("example.com" to SitePreferences(aggressive = true, blockScripts = true))
        ).withLayout(BrowserLayout.Compact).withShieldsLevel(ShieldsLevel.Aggressive)
        assertEquals(prefs, BrowserDataCodec.decode(BrowserDataCodec.encode(BrowserData(preferences = prefs))).preferences)
        val legacy = BrowserDataCodec.decode("""{"schema":0,"bottomAddressBar":true}""".toByteArray()).preferences
        assertEquals(BrowserLayout.Bottom, legacy.layout)
        assertEquals(50, legacy.glassIntensity)
        assertFalse(legacy.reduceGlass)
    }

    @Test
    fun migratesOnlyTheOldDefaultDockAndPreservesExplicitChoices() {
        val previous = """{"schema":3,"preferences":{"toolbar":["Back","Forward","NewTab","Tabs","Menu"]}}""".toByteArray()
        val custom = """{"schema":3,"preferences":{"toolbar":["Back","Sound","NewTab","Tabs","Menu"]}}""".toByteArray()
        assertEquals(ToolbarSlot.default, BrowserDataCodec.decode(previous).preferences.toolbar)
        assertEquals(
            listOf(ToolbarSlot.Back, ToolbarSlot.Sound, ToolbarSlot.NewTab, ToolbarSlot.Tabs, ToolbarSlot.Menu),
            BrowserDataCodec.decode(custom).preferences.toolbar
        )
        val chosen = BrowserData(preferences = Preferences(toolbar = ToolbarSlot.legacyDefault))
        assertEquals(chosen, BrowserDataCodec.decode(BrowserDataCodec.encode(chosen)))
    }

    @Test
    fun migratesLegacyPreferencesAndFiltersInvalidRecords() {
        val encoded = """{"schema":0,"engine":"bing","theme":"night","keepSiteData":"true","bookmarks":[
            {"id":"a","url":"https://example.com/","title":"Example"},
            {"id":"unsafe","url":"javascript:alert(1)","title":"invalid"},
            {"id":"a","url":"https://example.org/","title":"duplicate"}
        ]}""".toByteArray()
        val result = BrowserDataCodec.decode(encoded)
        assertEquals(SearchEngine.Bing, result.preferences.engine)
        assertEquals(BrowserTheme.Night, result.preferences.theme)
        assertFalse(result.preferences.keepSiteData)
        assertEquals(listOf(Bookmark("a", "https://example.com/", "Example")), result.bookmarks)
        assertEquals(result, BrowserDataCodec.decode(BrowserDataCodec.encode(result)))
    }

    @Test
    fun refusesAFileFromANewerSchema() {
        assertThrows(NewerBrowserDataException::class.java) {
            BrowserDataCodec.decode("""{"schema":4}""".toByteArray())
        }
    }

    @Test
    fun encryptsAuthenticatesAndRecoversTheLastGoodBackup() {
        val target = File(folder.root, "library")
        val key = SecretKeySpec(ByteArray(32) { it.toByte() }, "AES")
        val first = BrowserData(bookmarks = listOf(Bookmark("id", "https://example.com/private-entry", "Hidden")))
        val second = first.copy(preferences = Preferences(theme = BrowserTheme.Light))
        val store = LibraryFile(target) { key }
        store.write(first)
        val firstEnvelope = target.readBytes()
        store.write(second)
        val secondEnvelope = target.readBytes()
        assertFalse(String(secondEnvelope, Charsets.ISO_8859_1).contains("private-entry"))
        assertFalse(firstEnvelope.copyOfRange(5, 17).contentEquals(secondEnvelope.copyOfRange(5, 17)))
        assertEquals(second, LibraryFile(target) { key }.read())

        target.writeBytes(secondEnvelope.copyOf().apply { this[lastIndex] = (last().toInt() xor 1).toByte() })
        val recovered = LibraryFile(target) { key }
        assertEquals(first, recovered.read())
        recovered.write(BrowserData(), retainPrevious = false)
        assertFalse(File(target.path + ".bak").exists())
        assertEquals(BrowserData(), LibraryFile(target) { key }.read())
        assertTrue(target.exists())
    }
}
