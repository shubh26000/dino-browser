package com.shubh26000.dinobrowser.browser

import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.isWebAddress
import java.net.URLEncoder
import java.util.Locale
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal enum class BrowserPage(val title: String) {
    Browser("Browser"),
    Tabs("Open tabs"),
    Bookmarks("Bookmarks"),
    History("History"),
    Settings("Settings"),
    Downloads("Downloads"),
    About("About Dino")
}

internal sealed interface Destination {
    data class Web(val url: String) : Destination
    data class Internal(val page: BrowserPage) : Destination
    data class SettingLink(val path: String) : Destination
    data object Home : Destination
    data object Blocked : Destination
}

private val localCommand = Regex("""^@(bookmarks|history|tabs)(?:\s+([\s\S]*))?$""", RegexOption.IGNORE_CASE)
internal fun localScope(value: String): Pair<String, String>? = localCommand.matchEntire(value.trim())?.let {
    it.groupValues[1].lowercase() to it.groupValues[2]
}

internal object Navigation {
    private val searchOperator = Regex("^(site|filetype|intitle|inurl|before|after):", RegexOption.IGNORE_CASE)
    private val scheme = Regex("^[a-z][a-z0-9+.-]*:", RegexOption.IGNORE_CASE)
    private val localSuffix = Regex("^localhost(?::[0-9]+)?(?:[/?#].*)?$", RegexOption.IGNORE_CASE)
    private val hostPort = Regex("^(?:[^/:?#]+[.][^/:?#]+):[0-9]+(?:[/?#].*)?$")

    fun resolve(input: String, engine: SearchEngine): Destination {
        val text = wellFormed(input.trim())
        val shortcut = Regex("""^@(youtube|github)\s+(.+)$""", RegexOption.IGNORE_CASE).matchEntire(text)
        if (shortcut != null) {
            val site = if (shortcut.groupValues[1].equals("youtube", true)) {
                "https://www.youtube.com/results?search_query="
            } else {
                "https://github.com/search?q="
            }
            return Destination.Web(site + URLEncoder.encode(shortcut.groupValues[2], "UTF-8").replace("+", "%20"))
        }
        if (text.isEmpty()) return Destination.Web(engine.home)
        if (text.startsWith("dino://", ignoreCase = true)) {
            if (text.startsWith("dino://settings/", ignoreCase = true)) {
                val path = text.substringAfter("://").substringAfter('/').trimEnd('/').lowercase(Locale.ROOT)
                return if (SettingsRegistry.find(path) != null) Destination.SettingLink(path) else Destination.Blocked
            }
            return when (text.trimEnd('/').lowercase(Locale.ROOT)) {
                "dino://newtab", "dino://start" -> Destination.Home
                "dino://settings" -> Destination.Internal(BrowserPage.Settings)
                "dino://bookmarks" -> Destination.Internal(BrowserPage.Bookmarks)
                "dino://history" -> Destination.Internal(BrowserPage.History)
                "dino://downloads" -> Destination.Internal(BrowserPage.Downloads)
                "dino://about" -> Destination.Internal(BrowserPage.About)
                else -> Destination.Blocked
            }
        }
        val explicitWeb = text.startsWith("http://", true) || text.startsWith("https://", true)
        val operator = searchOperator.containsMatchIn(text)
        if (!operator && scheme.containsMatchIn(text) && !explicitWeb && !localSuffix.matches(text) && !hostPort.matches(text)) {
            return Destination.Blocked
        }
        val address = if (explicitWeb) text.substringAfter("://") else text.removePrefix("//")
        val authority = address.takeWhile { it != '/' && it != '?' && it != '#' }
        if (!operator && authority.isNotEmpty() && authority.none(Char::isWhitespace) && text.none(Char::isISOControl)) {
            val url = (if (explicitWeb) text else "https://" + text.removePrefix("//")).toHttpUrlOrNull()
            if (url != null &&
                url.username.isEmpty() &&
                url.password.isEmpty() &&
                (explicitWeb || url.host == "localhost" || '.' in url.host || ':' in url.host)
            ) {
                val canonical = url.toString()
                if (isWebAddress(canonical)) return Destination.Web(canonical)
            }
        }
        val encoded = URLEncoder.encode(text, "UTF-8").replace("+", "%20").replace("%7E", "~")
        return Destination.Web(engine.searchUrl + encoded)
    }

    private fun wellFormed(text: String): String = buildString(text.length) {
        var i = 0
        while (i < text.length) {
            val value = text[i++]
            when {
                value.isHighSurrogate() && i < text.length && text[i].isLowSurrogate() -> {
                    append(value)
                    append(text[i++])
                }
                value.isSurrogate() -> append('\uFFFD')
                else -> append(value)
            }
        }
    }
}
