package com.shubh26000.dinobrowser.data

import java.io.File
import java.io.IOException
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class BrowserDataCodecTest {
    @Test
    fun deviceLockIsOptInAndSurvivesRestart() {
        assertFalse(Preferences().lockPrivateOnLeave)
        val sample = BrowserData(preferences = Preferences(lockPrivateOnLeave = true))
        assertTrue(BrowserDataCodec.decode(BrowserDataCodec.encode(sample)).preferences.lockPrivateOnLeave)
    }

    @Test
    fun notebookAndWallpaperUpgradeRoundTrip() {
        val sample = BrowserData(notes = "Two\nlines", tasks = listOf(StartTask("Buy tea", true), StartTask("Read")))
        val loaded = BrowserDataCodec.decode(BrowserDataCodec.encode(sample))
        assertEquals(sample.notes, loaded.notes)
        assertEquals(sample.tasks, loaded.tasks)
        assertTrue(loaded.preferences.shufflePhotos)
        val legacy = """{"schema":3,"preferences":{"wallpaper":"Aurora","startPageLayoutRevision":3}}"""
        val existing = BrowserDataCodec.decode(legacy.toByteArray()).preferences
        assertEquals(StartWallpaper.Aurora, existing.wallpaper)
        assertFalse(existing.shufflePhotos)
        assertEquals(StartWallpaper.RedwoodMist, existing.copy(wallpaper = StartWallpaper.Theme).withShuffle(true).wallpaper)
    }

    @Test
    fun allDomainExceptionsSurviveRestart() {
        val domains = (1..125).map { "host$it.example.org" }.toSet()
        val data = BrowserData(preferences = Preferences(sites = mapOf("example.org" to SitePreferences(allowedDomains = domains))))
        assertEquals(domains, BrowserDataCodec.decode(BrowserDataCodec.encode(data)).preferences.sites["example.org"]?.allowedDomains)
    }

    @org.junit.Test
    fun revisionPreferencesAndTabOrderRoundTrip() {
        val preferences = Preferences(
            wallpaper = StartWallpaper.Waterfall,
            stereoWidth = 125,
            soundCrossfeed = true,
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
    fun upgradeResetsOldZoomAndKeepsOtherSiteSettings() {
        val legacy = """
            {"schema":3,"preferences":{"defaultZoom":200,"sites":{"example.com":{"zoom":175,"blockScripts":true}}}}
        """.trimIndent().toByteArray()
        val migrated = BrowserDataCodec.decode(legacy).preferences
        assertEquals(100, migrated.defaultZoom)
        assertEquals(SitePreferences(blockScripts = true), migrated.sites.getValue("example.com"))

        val chosen = BrowserData(preferences = migrated.copy(defaultZoom = 125, sites = mapOf("example.com" to SitePreferences(zoom = 90))))
        assertEquals(chosen, BrowserDataCodec.decode(BrowserDataCodec.encode(chosen)))
    }

    @Test
    fun scrollCollapseReturnsForTheStockPreviewDockAndKeepsNewExplicitChoices() {
        val stock = """{"schema":3,"preferences":{"toolbarLayoutRevision":3,"toolbar":["Home","Bookmark","Search","Tabs","Menu"],"hideToolbars":false}}""".toByteArray()
        val optedOut = """{"schema":3,"preferences":{"toolbarLayoutRevision":4,"toolbar":["Home","Bookmark","Search","Tabs","Menu"],"hideToolbars":false}}""".toByteArray()
        assertTrue(BrowserDataCodec.decode(stock).preferences.hideToolbars)
        assertFalse(BrowserDataCodec.decode(optedOut).preferences.hideToolbars)
    }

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
        val previousDock = """{"schema":3,"preferences":{"toolbarLayoutRevision":2,"toolbar":["Home","Bookmark","NewTab","Tabs","Menu"]}}""".toByteArray()
        assertEquals(ToolbarSlot.default, BrowserDataCodec.decode(previous).preferences.toolbar)
        assertEquals(ToolbarSlot.default, BrowserDataCodec.decode(previousDock).preferences.toolbar)
        assertEquals(
            listOf(ToolbarSlot.Back, ToolbarSlot.Sound, ToolbarSlot.NewTab, ToolbarSlot.Tabs, ToolbarSlot.Menu),
            BrowserDataCodec.decode(custom).preferences.toolbar
        )
        val chosen = BrowserData(preferences = Preferences(toolbar = ToolbarSlot.legacyDefault))
        assertEquals(chosen, BrowserDataCodec.decode(BrowserDataCodec.encode(chosen)))
    }

    @Test
    fun stockStartPageBecomesWallpaperOnlyAndCustomizedStartPageSurvives() {
        val previous = """{"schema":3,"preferences":{"wallpaper":"Theme","showClock":true,"showSearchBox":true,"showShortcuts":true,"startWidgets":true}}""".toByteArray()
        val minimal = BrowserDataCodec.decode(previous).preferences
        assertEquals(StartWallpaper.RedwoodMist, minimal.wallpaper)
        assertFalse(minimal.showClock || minimal.showSearchBox || minimal.showShortcuts || minimal.startWidgets)
        val customized = """{"schema":3,"preferences":{"wallpaper":"Waterfall","showClock":true,"showSearchBox":false,"showShortcuts":true,"startWidgets":false}}""".toByteArray()
        val restored = BrowserDataCodec.decode(customized).preferences
        assertEquals(StartWallpaper.Waterfall, restored.wallpaper)
        assertTrue(restored.showClock && restored.showShortcuts)
        assertFalse(restored.showSearchBox || restored.startWidgets)
    }

    @Test
    fun redwoodIsTheDefaultAndTheOldStockWallpaperMigratesOnce() {
        assertEquals(StartWallpaper.RedwoodMist, BrowserData().preferences.wallpaper)
        val missing = """{"schema":3,"preferences":{}}""".toByteArray()
        assertEquals(StartWallpaper.RedwoodMist, BrowserDataCodec.decode(missing).preferences.wallpaper)
        val stock = """{"schema":3,"preferences":{"startPageLayoutRevision":2,"wallpaper":"DesertDusk","showClock":false,"showSearchBox":false,"showShortcuts":false,"startWidgets":false}}"""
        val migrated = BrowserDataCodec.decode(stock.toByteArray()).preferences
        assertEquals(StartWallpaper.RedwoodMist, migrated.wallpaper)
        assertFalse(migrated.showClock || migrated.showSearchBox || migrated.showShortcuts || migrated.startWidgets)

        val customized = stock.replace("\"showClock\":false", "\"showClock\":true")
        assertEquals(StartWallpaper.DesertDusk, BrowserDataCodec.decode(customized.toByteArray()).preferences.wallpaper)
        val pickedAfterUpgrade = BrowserData(preferences = migrated.copy(wallpaper = StartWallpaper.DesertDusk))
        assertEquals(pickedAfterUpgrade, BrowserDataCodec.decode(BrowserDataCodec.encode(pickedAfterUpgrade)))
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
    fun failedClearAfterRecoveryKeepsTheLastReadableCopy() {
        val target = File(folder.root, "library")
        val key = SecretKeySpec(ByteArray(32) { it.toByte() }, "AES")
        val saved = BrowserData(bookmarks = listOf(Bookmark("id", "https://example.org/", "Saved")))
        val store = LibraryFile(target) { key }
        store.write(saved)
        store.write(saved)
        // A directory in place of the primary file makes the atomic rename fail.
        assertTrue(target.delete())
        assertTrue(target.mkdir())
        val recovered = LibraryFile(target) { key }
        assertEquals(saved, recovered.read())
        assertThrows(IOException::class.java) { recovered.write(BrowserData(), retainPrevious = false) }
        assertEquals(saved, LibraryFile(target) { key }.read())
        assertTrue(target.delete())
        recovered.write(BrowserData(), retainPrevious = false)
        assertFalse(File(folder.root, "library.bak").exists())
        assertEquals(BrowserData(), LibraryFile(target) { key }.read())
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
