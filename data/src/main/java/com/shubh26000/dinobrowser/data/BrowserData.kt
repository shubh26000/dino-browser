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

data class Preferences(
    val engine: SearchEngine = SearchEngine.Google,
    val theme: BrowserTheme = BrowserTheme.Dino,
    val bottomAddressBar: Boolean = false,
    val restoreTabs: Boolean = false,
    val keepSiteData: Boolean = false,
    val persistCache: Boolean = false,
    val matchSiteColors: Boolean = true
)

data class Visit(val url: String, val title: String, val timeMillis: Long)
data class Bookmark(val id: String, val url: String, val title: String, val folder: String = "")
data class Shortcut(val id: String, val url: String, val title: String)
data class SavedTab(val id: String, val url: String?, val title: String, val pinned: Boolean, val lastUsed: Long)
data class SavedSession(val active: String?, val tabs: List<SavedTab>)

data class BrowserData(
    val preferences: Preferences = Preferences(),
    val bookmarks: List<Bookmark> = emptyList(),
    val history: List<Visit> = emptyList(),
    val shortcuts: List<Shortcut>? = null,
    val session: SavedSession? = null
)

internal const val MAX_URL_LENGTH = 8192
internal const val MAX_BOOKMARKS = 1500
internal const val MAX_VISITS = 3000
internal const val MAX_SHORTCUTS = 24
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
