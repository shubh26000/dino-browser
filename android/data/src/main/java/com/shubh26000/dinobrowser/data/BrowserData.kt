package com.shubh26000.dinobrowser.data

import java.net.URI
import java.util.Locale

enum class SearchEngine(val label: String, val home: String, val searchUrl: String) {
    Google("Google", "https://www.google.com", "https://www.google.com/search?q="),
    Bing("Bing", "https://www.bing.com", "https://www.bing.com/search?q="),
    DuckDuckGo("DuckDuckGo", "https://duckduckgo.com", "https://duckduckgo.com/?q=")
}

enum class BrowserTheme(val title: String) {
    Dino("Dino"),
    System("System"),
    Light("Light"),
    Dark("Dark"),
    Daylight("Daylight"),
    Night("Dino Night"),
    Aurora("Aurora"),
    Ember("Ember"),
    Green("Green"),
    HighContrast("High contrast")
}

enum class ToolbarSlot {
    Back,
    Forward,
    Reload,
    NewTab,
    Search,
    Home,
    Bookmark,
    Share,
    Shields,
    Sound,
    Downloads,
    Tabs,
    Menu;

    companion object {
        val default = listOf(Home, Bookmark, Search, Tabs, Menu)
        internal val previousDefault = listOf(Home, Bookmark, NewTab, Tabs, Menu)
        internal val legacyDefault = listOf(Back, Forward, NewTab, Tabs, Menu)
        fun normalize(items: List<ToolbarSlot>): List<ToolbarSlot> = items.distinct()
            .takeIf { it.size == 5 && Tabs in it && Menu in it } ?: default
    }
}

enum class PanelTile {
    Shields,
    Sound,
    Https,
    Desktop,
    Mute,
    Find,
    Bookmark,
    Zoom,
    Save,
    Print,
    SiteData,
    Share,
    HomeShortcut,
    Tracking,
    History,
    Theme;

    companion object {
        val default = listOf(Shields, Sound, Https, Desktop, Theme, Mute, Find, Bookmark)
    }
}

enum class MotionMode { System, Reduced, Off }
enum class BrowserLayout { Classic, Bottom, Compact }
enum class ShieldsLevel { Standard, Aggressive, Off }
enum class StartWallpaper { Theme, AlpineLake, Waterfall, DesertDusk, MilkyWay, PacificCoast, Aurora, Canyon, RedwoodMist, Custom }

internal val defaultStartWallpaper = StartWallpaper.RedwoodMist
enum class SoundOutput { Auto, Speakers, Headphones }

data class SitePreferences(
    val shields: Boolean? = null,
    val trackers: Boolean? = null,
    val trackingParameters: Boolean? = null,
    val https: Boolean? = null,
    val thirdPartyCookies: Boolean? = null,
    val desktop: Boolean? = null,
    val zoom: Int? = null,
    val muted: Boolean = false,
    val equalizer: Boolean = false,
    val bands: List<Int> = List(10) { 0 },
    val allowedDomains: Set<String> = emptySet(),
    val aggressive: Boolean? = null,
    val blockScripts: Boolean = false
)

data class Preferences(
    val engine: SearchEngine = SearchEngine.Google,
    val theme: BrowserTheme = BrowserTheme.Dino,
    val bottomAddressBar: Boolean = false,
    val restoreTabs: Boolean = true,
    val keepSiteData: Boolean = false,
    val persistCache: Boolean = false,
    val matchSiteColors: Boolean = true,
    val suggestions: Boolean = true,
    val fullAddress: Boolean = false,
    val externalNewTab: Boolean = true,
    val showClock: Boolean = true,
    val showDate: Boolean = true,
    val clock24: Boolean = false,
    val showSeconds: Boolean = false,
    val showSearchBox: Boolean = false,
    val showShortcuts: Boolean = true,
    val wallpaper: StartWallpaper = defaultStartWallpaper,
    val shufflePhotos: Boolean = true,
    val photoRevision: String = "",
    val extensions: List<SiteExtension> = emptyList(),
    val networkFilters: List<String> = emptyList(),
    val managedDownloads: Boolean = false,
    val startWidgets: Boolean = false,
    val haptic: Boolean = true,
    val swipePanel: Boolean = true,
    val swipeTabs: Boolean = true,
    val pageGestures: Boolean = true,
    val invertGestures: Boolean = false,
    val gestureDistance: Int = 72,
    val mouseHistory: Boolean = true,
    val horizontalWheel: Boolean = false,
    val pullRefresh: Boolean = false,
    val keyboardShortcuts: Boolean = true,
    val tintSystemBars: Boolean = true,
    val hideToolbars: Boolean = true,
    val securePrivate: Boolean = true,
    val lockPrivateOnLeave: Boolean = false,
    val closePrivateOnLeave: Boolean = false,
    val privateNotification: Boolean = true,
    val soundEnabled: Boolean = true,
    val soundLimiter: Boolean = true,
    val soundCrossfeed: Boolean = false,
    val stereoWidth: Int = 100,
    val soundPreamp: Int = 0,
    val rememberEqualizer: Boolean = true,
    val soundCompareToggle: Boolean = false,
    val soundOutput: SoundOutput = SoundOutput.Auto,
    val soundUseRoute: Boolean = false,
    val soundBackground: Boolean = true,
    val mediaNotification: Boolean = false,
    val pictureInPicture: Boolean = true,
    val customPresets: Map<String, List<Int>> = emptyMap(),
    val autoUpdate: Boolean = true,
    val updatesWiFi: Boolean = true,
    val tabList: Boolean = false,
    val desktopByDefault: Boolean = false,
    val openNextToCurrent: Boolean = false,
    val confirmCloseMany: Boolean = true,
    val blockPopups: Boolean = true,
    val shieldsEnabled: Boolean = true,
    val blockTrackers: Boolean = true,
    val stripTracking: Boolean = true,
    val httpsFirst: Boolean = true,
    val blockThirdParty: Boolean = true,
    val customHosts: Set<String> = emptySet(),
    val customHostsEnabled: Boolean = true,
    val cosmeticFiltering: Boolean = false,
    val safeBrowsing: Boolean = false,
    val askForMedia: Boolean = false,
    val recordConsole: Boolean = false,
    val showDownloadNotifications: Boolean = true,
    val askDownloads: Boolean = false,
    val zoomEnabled: Boolean = true,
    val defaultZoom: Int = 100,
    val motion: MotionMode = MotionMode.System,
    val toolbar: List<ToolbarSlot> = ToolbarSlot.default,
    val tiles: List<PanelTile> = PanelTile.default,
    val sites: Map<String, SitePreferences> = emptyMap(),
    val compactChrome: Boolean = false,
    val glassIntensity: Int = 50,
    val reduceGlass: Boolean = false,
    val hiddenMenuActions: Set<String> = emptySet(),
    val pinnedMenuActions: List<String> = emptyList(),
    val smartMenuOrder: Boolean = false,
    val menuActionCounts: Map<String, Int> = emptyMap(),
    val aggressiveShields: Boolean = false,
    val hiddenQuickSettings: Set<String> = emptySet()
) {
    val layout: BrowserLayout
        get() = when {
            compactChrome -> BrowserLayout.Compact
            bottomAddressBar -> BrowserLayout.Bottom
            else -> BrowserLayout.Classic
        }

    fun withLayout(layout: BrowserLayout): Preferences = copy(bottomAddressBar = layout != BrowserLayout.Classic, compactChrome = layout == BrowserLayout.Compact)

    val shieldsLevel: ShieldsLevel
        get() = when {
            !shieldsEnabled -> ShieldsLevel.Off
            aggressiveShields -> ShieldsLevel.Aggressive
            else -> ShieldsLevel.Standard
        }

    fun withShieldsLevel(level: ShieldsLevel): Preferences = copy(shieldsEnabled = level != ShieldsLevel.Off, aggressiveShields = level == ShieldsLevel.Aggressive)
}

fun Preferences.withSite(host: String, change: (SitePreferences) -> SitePreferences): Preferences {
    val next = change(sites[host] ?: SitePreferences())
    val updates = sites - host
    return copy(sites = if (next == SitePreferences()) updates else updates.entries.takeLastLimited(249) + (host to next))
}

private fun <K, V> Set<Map.Entry<K, V>>.takeLastLimited(limit: Int): Map<K, V> = toList().takeLast(limit).associate { it.key to it.value }

data class Visit(val url: String, val title: String, val timeMillis: Long)
data class Bookmark(val id: String, val url: String, val title: String, val folder: String = "")
data class Shortcut(val id: String, val url: String, val title: String)
val defaultShortcuts = listOf(
    Shortcut("wiki", "https://www.wikipedia.org/", "Wikipedia"),
    Shortcut("youtube", "https://m.youtube.com/", "YouTube"),
    Shortcut("github", "https://github.com/", "GitHub")
)
data class SavedTab(val id: String, val url: String?, val title: String, val pinned: Boolean, val lastUsed: Long, val group: String? = null)
data class SavedSession(val active: String?, val tabs: List<SavedTab>)
data class PendingUpdateSession(val versionCode: Long, val session: SavedSession)

fun Preferences.withShuffle(enabled: Boolean): Preferences = copy(
    shufflePhotos = enabled,
    wallpaper = if (enabled && wallpaper in setOf(StartWallpaper.Theme, StartWallpaper.Custom)) defaultStartWallpaper else wallpaper
)

data class StartTask(val text: String, val done: Boolean = false)

data class SiteExtension(
    val name: String,
    val origin: String,
    val css: String,
    val script: String,
    val enabled: Boolean = true
)

data class FileTransfer(
    val id: String,
    val url: String,
    val title: String,
    val validator: String = "",
    val total: Long = -1L,
    val complete: Boolean = false
)

data class BrowserData(
    val preferences: Preferences = Preferences(),
    val bookmarks: List<Bookmark> = emptyList(),
    val history: List<Visit> = emptyList(),
    val shortcuts: List<Shortcut>? = null,
    val session: SavedSession? = null,
    val pendingUpdate: PendingUpdateSession? = null,
    val notes: String = "",
    val transfers: List<FileTransfer> = emptyList(),
    val tasks: List<StartTask> = emptyList()
)

internal const val MAX_URL_LENGTH = 8192
internal const val MAX_BOOKMARKS = 1500
internal const val MAX_VISITS = 3000
const val MAX_SHORTCUTS = 24
const val MAX_SAVED_TABS = 20

fun isWebAddress(value: String): Boolean {
    if (value.length > MAX_URL_LENGTH) return false
    return runCatching {
        val uri = URI(value)
        uri.scheme?.lowercase(Locale.ROOT) in setOf("http", "https") &&
            uri.host != null &&
            uri.rawUserInfo == null &&
            uri.port <= 65535
    }.getOrDefault(false)
}
