package com.shubh26000.dinobrowser.data

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

internal class NewerBrowserDataException : IllegalStateException("A newer Dino version wrote this library.")

internal object BrowserDataCodec {
    fun encode(data: BrowserData): ByteArray = JSONObject().apply {
        put("schema", 1)
        put(
            "preferences",
            JSONObject().apply {
                put("engine", data.preferences.engine.name)
                put("theme", data.preferences.theme.name)
                put("bottomAddressBar", data.preferences.bottomAddressBar)
                put("restoreTabs", data.preferences.restoreTabs)
                put("keepSiteData", data.preferences.keepSiteData)
                put("persistCache", data.preferences.persistCache)
                put("matchSiteColors", data.preferences.matchSiteColors)
            }
        )
        put(
            "bookmarks",
            JSONArray(
                data.bookmarks.take(MAX_BOOKMARKS).map {
                    link(it.url, it.title).put("id", it.id).put("folder", it.folder)
                }
            )
        )
        put(
            "history",
            JSONArray(
                data.history.take(MAX_VISITS).map {
                    link(it.url, it.title).put("at", it.timeMillis)
                }
            )
        )
        data.shortcuts?.let { shortcuts ->
            put(
                "shortcuts",
                JSONArray(
                    shortcuts.take(MAX_SHORTCUTS).map {
                        link(it.url, it.title).put("id", it.id)
                    }
                )
            )
        }
        data.session?.let { session ->
            put(
                "session",
                JSONObject().apply {
                    put("active", session.active)
                    put(
                        "tabs",
                        JSONArray(
                            session.tabs.take(MAX_SAVED_TABS).map {
                                link(it.url, it.title).put("id", it.id).put("pin", it.pinned).put("used", it.lastUsed)
                            }
                        )
                    )
                }
            )
        }
    }.toString().toByteArray(Charsets.UTF_8)

    fun decode(bytes: ByteArray): BrowserData {
        val state = JSONObject(bytes.toString(Charsets.UTF_8))
        val rawVersion = state.opt("schema")
        if (rawVersion !is Int) throw JSONException("Missing or invalid Dino library schema.")
        if (rawVersion > 1) throw NewerBrowserDataException()
        if (rawVersion < 0) throw JSONException("Invalid Dino library schema.")
        // Schema 0 stored preferences directly in the root object.
        val prefs = if (rawVersion == 0) state else state.getJSONObject("preferences")
        return BrowserData(
            preferences = Preferences(
                engine = choice(prefs.text("engine", 32), SearchEngine.Google),
                theme = choice(prefs.text("theme", 32), BrowserTheme.Dino),
                bottomAddressBar = prefs.flag("bottomAddressBar"),
                restoreTabs = prefs.flag("restoreTabs"),
                keepSiteData = prefs.flag("keepSiteData"),
                persistCache = prefs.flag("persistCache"),
                matchSiteColors = prefs.flag("matchSiteColors", true)
            ),
            bookmarks = state.entries("bookmarks", MAX_BOOKMARKS) { entry ->
                val id = entry.id() ?: return@entries null
                val url = entry.url() ?: return@entries null
                Bookmark(id, url, entry.title(url), entry.text("folder", 160))
            }.distinctBy(Bookmark::id),
            history = state.entries("history", MAX_VISITS) { entry ->
                val url = entry.url() ?: return@entries null
                val time = entry.optLong("at", -1)
                if (time < 0) return@entries null
                Visit(url, entry.title(url), time)
            }.sortedByDescending(Visit::timeMillis),
            shortcuts = if (state.has("shortcuts")) {
                state.entries("shortcuts", MAX_SHORTCUTS) { entry ->
                    val id = entry.id() ?: return@entries null
                    val url = entry.url() ?: return@entries null
                    Shortcut(id, url, entry.title(url))
                }.distinctBy(Shortcut::id)
            } else {
                null
            },
            session = state.optJSONObject("session")?.let(::decodeSession)
        )
    }

    private fun decodeSession(session: JSONObject): SavedSession? {
        val tabs = session.entries("tabs", MAX_SAVED_TABS) { tab ->
            val id = tab.id() ?: return@entries null
            val url = if (tab.has("url")) tab.url() ?: return@entries null else null
            SavedTab(id, url, tab.title(url.orEmpty()), tab.flag("pin"), tab.optLong("used").coerceAtLeast(0))
        }.distinctBy(SavedTab::id)
        if (tabs.isEmpty()) return null
        val active = session.text("active", 64).takeIf { id -> tabs.any { it.id == id } }
        return SavedSession(active ?: tabs.first().id, tabs)
    }

    private fun link(url: String?, title: String) = JSONObject().put("url", url).put("title", title.take(512))

    private fun JSONObject.text(key: String, limit: Int) = (opt(key) as? String).orEmpty().take(limit)
    private fun JSONObject.flag(key: String, fallback: Boolean = false) = opt(key) as? Boolean ?: fallback
    private fun JSONObject.url() = (opt("url") as? String)?.takeIf(::isWebAddress)
    private fun JSONObject.id() = (opt("id") as? String)?.takeIf {
        it.length in 1..64 &&
            it.all { c ->
                c.isLetterOrDigit() || c == '-' || c == '_'
            }
    }
    private fun JSONObject.title(fallback: String) = text("title", 512).ifBlank { fallback.take(512) }

    private fun <T : Any> JSONObject.entries(key: String, limit: Int, read: (JSONObject) -> T?): List<T> {
        val array = optJSONArray(key) ?: return emptyList()
        return (0 until minOf(array.length(), limit)).mapNotNull { array.optJSONObject(it)?.let(read) }
    }

    private inline fun <reified T : Enum<T>> choice(value: String, default: T) = enumValues<T>().firstOrNull { it.name.equals(value, ignoreCase = true) } ?: default
}
