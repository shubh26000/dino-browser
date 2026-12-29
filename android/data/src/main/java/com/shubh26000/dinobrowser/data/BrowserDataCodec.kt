package com.shubh26000.dinobrowser.data

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

internal class NewerBrowserDataException : IllegalStateException("A newer Dino version wrote this library.")

internal object BrowserDataCodec {
    private val startPageWidgets = listOf("showClock", "showSearchBox", "showShortcuts", "startWidgets")

    fun encode(data: BrowserData): ByteArray = JSONObject().apply {
        put("schema", 3)
        put(
            "transfers",
            JSONArray(
                data.transfers.map {
                    JSONObject().put("id", it.id).put("url", it.url).put("title", it.title)
                        .put("validator", it.validator).put("total", it.total).put("complete", it.complete)
                }
            )
        )
        put("notes", data.notes.take(8000))
        put("tasks", JSONArray(data.tasks.take(50).map { JSONObject().put("text", it.text.take(200)).put("done", it.done) }))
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
                put("suggestions", data.preferences.suggestions)
                put("fullAddress", data.preferences.fullAddress)
                put("externalNewTab", data.preferences.externalNewTab)
                put("showClock", data.preferences.showClock)
                put("showDate", data.preferences.showDate)
                put("clock24", data.preferences.clock24)
                put("showSeconds", data.preferences.showSeconds)
                put("showSearchBox", data.preferences.showSearchBox)
                put("showShortcuts", data.preferences.showShortcuts)
                put("wallpaper", data.preferences.wallpaper.name)
                put("photoRevision", data.preferences.photoRevision)
                put("managedDownloads", data.preferences.managedDownloads)
                put("networkFilters", JSONArray(data.preferences.networkFilters))
                put(
                    "extensions",
                    JSONArray(
                        data.preferences.extensions.map {
                            JSONObject().put("name", it.name).put("origin", it.origin).put("css", it.css)
                                .put("script", it.script).put("enabled", it.enabled)
                        }
                    )
                )
                put("shufflePhotos", data.preferences.shufflePhotos)
                put("startWidgets", data.preferences.startWidgets)
                put("pageGestures", data.preferences.pageGestures)
                put("invertGestures", data.preferences.invertGestures)
                put("gestureDistance", data.preferences.gestureDistance)
                put("mouseHistory", data.preferences.mouseHistory)
                put("horizontalWheel", data.preferences.horizontalWheel)
                put("pullRefresh", data.preferences.pullRefresh)
                put("soundOutput", data.preferences.soundOutput.name)
                put("soundUseRoute", data.preferences.soundUseRoute)
                put("soundBackground", data.preferences.soundBackground)
                put("mediaNotification", data.preferences.mediaNotification)
                put("pictureInPicture", data.preferences.pictureInPicture)
                put("customPresets", JSONObject().apply { data.preferences.customPresets.forEach { (name, curve) -> put(name, JSONArray(curve)) } })
                put("customHosts", JSONArray(data.preferences.customHosts))
                put("customHostsEnabled", data.preferences.customHostsEnabled)
                put("cosmeticFiltering", data.preferences.cosmeticFiltering)
                put("safeBrowsing", data.preferences.safeBrowsing)
                put("askForMedia", data.preferences.askForMedia)
                put("recordConsole", data.preferences.recordConsole)
                put("haptic", data.preferences.haptic)
                put("swipePanel", data.preferences.swipePanel)
                put("swipeTabs", data.preferences.swipeTabs)
                put("keyboardShortcuts", data.preferences.keyboardShortcuts)
                put("tintSystemBars", data.preferences.tintSystemBars)
                put("hideToolbars", data.preferences.hideToolbars)
                put("securePrivate", data.preferences.securePrivate)
                put("lockPrivateOnLeave", data.preferences.lockPrivateOnLeave)
                put("closePrivateOnLeave", data.preferences.closePrivateOnLeave)
                put("privateNotification", data.preferences.privateNotification)
                put("soundEnabled", data.preferences.soundEnabled)
                put("soundLimiter", data.preferences.soundLimiter)
                put("soundCrossfeed", data.preferences.soundCrossfeed)
                put("stereoWidth", data.preferences.stereoWidth)
                put("soundPreamp", data.preferences.soundPreamp)
                put("rememberEqualizer", data.preferences.rememberEqualizer)
                put("soundCompareToggle", data.preferences.soundCompareToggle)
                put("autoUpdate", data.preferences.autoUpdate)
                put("updatesWiFi", data.preferences.updatesWiFi)
                put("tabList", data.preferences.tabList)
                put("desktopByDefault", data.preferences.desktopByDefault)
                put("openNextToCurrent", data.preferences.openNextToCurrent)
                put("confirmCloseMany", data.preferences.confirmCloseMany)
                put("blockPopups", data.preferences.blockPopups)
                put("shieldsEnabled", data.preferences.shieldsEnabled)
                put("blockTrackers", data.preferences.blockTrackers)
                put("stripTracking", data.preferences.stripTracking)
                put("httpsFirst", data.preferences.httpsFirst)
                put("blockThirdParty", data.preferences.blockThirdParty)
                put("showDownloadNotifications", data.preferences.showDownloadNotifications)
                put("askDownloads", data.preferences.askDownloads)
                put("zoomEnabled", data.preferences.zoomEnabled)
                put("defaultZoom", data.preferences.defaultZoom)
                put("pageZoomRevision", 1)
                put("motion", data.preferences.motion.name)
                put("toolbar", JSONArray(data.preferences.toolbar.map { it.name }))
                put("toolbarLayoutRevision", 4)
                put("startPageLayoutRevision", 3)
                put("tiles", JSONArray(data.preferences.tiles.map { it.name }))
                put("compactChrome", data.preferences.compactChrome)
                put("glassIntensity", data.preferences.glassIntensity)
                put("reduceGlass", data.preferences.reduceGlass)
                put("hiddenMenuActions", JSONArray(data.preferences.hiddenMenuActions.toList()))
                put("pinnedMenuActions", JSONArray(data.preferences.pinnedMenuActions))
                put("smartMenuOrder", data.preferences.smartMenuOrder)
                put("menuActionCounts", JSONObject(data.preferences.menuActionCounts))
                put("aggressiveShields", data.preferences.aggressiveShields)
                put("hiddenQuickSettings", JSONArray(data.preferences.hiddenQuickSettings.toList()))
                put(
                    "sites",
                    JSONObject().apply {
                        data.preferences.sites.entries.take(250).forEach { (host, rule) ->
                            put(
                                host,
                                JSONObject().apply {
                                    put("shields", rule.shields)
                                    put("trackers", rule.trackers)
                                    put("trackingParameters", rule.trackingParameters)
                                    put("https", rule.https)
                                    put("thirdPartyCookies", rule.thirdPartyCookies)
                                    put("desktop", rule.desktop)
                                    put("zoom", rule.zoom)
                                    put("muted", rule.muted)
                                    put("equalizer", rule.equalizer)
                                    put("bands", JSONArray(rule.bands.take(10)))
                                    put("allowed", JSONArray(rule.allowedDomains.toList()))
                                    put("aggressive", rule.aggressive)
                                    put("blockScripts", rule.blockScripts)
                                }
                            )
                        }
                    }
                )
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
        data.session?.let { put("session", encodeSession(it)) }
        data.pendingUpdate?.let { pending ->
            put("pendingUpdate", JSONObject().put("versionCode", pending.versionCode).put("session", encodeSession(pending.session)))
        }
    }.toString().toByteArray(Charsets.UTF_8)

    private fun encodeSession(session: SavedSession) = JSONObject().apply {
        put("active", session.active)
        put(
            "tabs",
            JSONArray(
                session.tabs.take(MAX_SAVED_TABS).map {
                    link(it.url, it.title).put("id", it.id).put("pin", it.pinned).put("used", it.lastUsed).put("group", it.group)
                }
            )
        )
    }

    fun decode(bytes: ByteArray): BrowserData {
        val state = JSONObject(bytes.toString(Charsets.UTF_8))
        val rawVersion = state.opt("schema")
        if (rawVersion !is Int) throw JSONException("Missing or invalid Dino library schema.")
        if (rawVersion > 3) throw NewerBrowserDataException()
        if (rawVersion < 0) throw JSONException("Invalid Dino library schema.")
        // Schema 0 stored preferences directly in the root object.
        val prefs = if (rawVersion == 0) state else state.getJSONObject("preferences")
        val hasPageZoom = prefs.optInt("pageZoomRevision") >= 1
        val dockRevision = prefs.optInt("toolbarLayoutRevision")
        val storedToolbar = prefs.names<ToolbarSlot>("toolbar")
        val stockToolbar = storedToolbar == null ||
            (dockRevision < 2 && storedToolbar == ToolbarSlot.legacyDefault) ||
            (dockRevision < 3 && storedToolbar == ToolbarSlot.previousDefault)
        val startPageRevision = prefs.optInt("startPageLayoutRevision")
        val savedWallpaper = choice(prefs.text("wallpaper", 32), defaultStartWallpaper)
        val previousStartDefaults = startPageRevision < 2 &&
            !state.has("shortcuts") &&
            startPageWidgets.all { prefs.flag(it, true) }
        val previousStockWallpaper = startPageRevision == 2 &&
            savedWallpaper == StartWallpaper.DesertDusk &&
            !state.has("shortcuts") &&
            startPageWidgets.none { prefs.flag(it) } &&
            prefs.flag("showDate", true) &&
            !prefs.flag("clock24") &&
            !prefs.flag("showSeconds")
        val wallpaper = if (previousStockWallpaper || (previousStartDefaults && savedWallpaper == StartWallpaper.Theme)) {
            defaultStartWallpaper
        } else {
            savedWallpaper
        }
        val transfers = state.optJSONArray("transfers") ?: JSONArray()
        val extensions = prefs.optJSONArray("extensions") ?: JSONArray()
        val filters = prefs.optJSONArray("networkFilters") ?: JSONArray()
        val tasks = state.optJSONArray("tasks")
        return BrowserData(
            transfers = (0 until minOf(100, transfers.length())).mapNotNull { i ->
                val row = transfers.optJSONObject(i) ?: return@mapNotNull null
                val id = row.text("id", 36)
                val url = row.text("url", 8192)
                if (!id.matches(Regex("[a-f0-9-]{36}")) || !isWebAddress(url)) return@mapNotNull null
                FileTransfer(id, url, row.text("title", 128), row.text("validator", 512), row.optLong("total", -1L), row.flag("complete", false))
            }.distinctBy { it.id },
            notes = state.text("notes", 8000),
            tasks = (0 until minOf(50, tasks?.length() ?: 0)).mapNotNull { index ->
                val item = tasks?.optJSONObject(index) ?: return@mapNotNull null
                val text = item.text("text", 200).trim()
                if (text.isEmpty()) null else StartTask(text, item.flag("done"))
            },
            preferences = Preferences(
                engine = choice(prefs.text("engine", 32), SearchEngine.Google),
                theme = choice(prefs.text("theme", 32), BrowserTheme.Dino),
                bottomAddressBar = prefs.flag("bottomAddressBar"),
                restoreTabs = prefs.flag("restoreTabs", true),
                keepSiteData = prefs.flag("keepSiteData"),
                persistCache = prefs.flag("persistCache"),
                matchSiteColors = prefs.flag("matchSiteColors", true),
                suggestions = prefs.flag("suggestions", true),
                fullAddress = prefs.flag("fullAddress", false),
                externalNewTab = prefs.flag("externalNewTab", true),
                showClock = !previousStartDefaults && prefs.flag("showClock", false),
                showDate = prefs.flag("showDate", true),
                clock24 = prefs.flag("clock24", false),
                showSeconds = prefs.flag("showSeconds", false),
                showSearchBox = !previousStartDefaults && prefs.flag("showSearchBox", false),
                showShortcuts = !previousStartDefaults && prefs.flag("showShortcuts", state.has("shortcuts")),
                wallpaper = wallpaper,
                photoRevision = prefs.text("photoRevision", 36),
                managedDownloads = prefs.flag("managedDownloads", false),
                networkFilters = (0 until minOf(5000, filters.length())).map { filters.optString(it).take(350) },
                extensions = (0 until minOf(8, extensions.length())).mapNotNull { i ->
                    val row = extensions.optJSONObject(i) ?: return@mapNotNull null
                    SiteExtension(row.text("name", 64), row.text("origin", 270), row.text("css", 65536), row.text("script", 65536), row.flag("enabled", false))
                },
                // Old versions offered only pinned photos. Keep existing choices on upgrade.
                shufflePhotos = prefs.flag("shufflePhotos", !prefs.has("wallpaper")) && wallpaper != StartWallpaper.Theme,
                startWidgets = !previousStartDefaults && prefs.flag("startWidgets", false),
                pageGestures = prefs.flag("pageGestures", true),
                invertGestures = prefs.flag("invertGestures"),
                gestureDistance = prefs.optInt("gestureDistance", 72).coerceIn(36, 144),
                mouseHistory = prefs.flag("mouseHistory", true),
                horizontalWheel = prefs.flag("horizontalWheel"),
                pullRefresh = prefs.flag("pullRefresh"),
                soundOutput = choice(prefs.text("soundOutput", 32), SoundOutput.Auto),
                soundUseRoute = prefs.flag("soundUseRoute"),
                soundBackground = prefs.flag("soundBackground", true),
                mediaNotification = prefs.flag("mediaNotification"),
                pictureInPicture = prefs.flag("pictureInPicture", true),
                customPresets = readPresets(prefs.optJSONObject("customPresets")),
                customHosts = readHosts(prefs.optJSONArray("customHosts")),
                customHostsEnabled = prefs.flag("customHostsEnabled", true),
                cosmeticFiltering = prefs.flag("cosmeticFiltering"),
                safeBrowsing = prefs.flag("safeBrowsing"),
                askForMedia = prefs.flag("askForMedia"),
                recordConsole = prefs.flag("recordConsole"),
                haptic = prefs.flag("haptic", true),
                swipePanel = prefs.flag("swipePanel", true),
                swipeTabs = prefs.flag("swipeTabs", true),
                keyboardShortcuts = prefs.flag("keyboardShortcuts", true),
                tintSystemBars = prefs.flag("tintSystemBars", true),
                hideToolbars = (dockRevision < 4 && (stockToolbar || storedToolbar == ToolbarSlot.default)) || prefs.flag("hideToolbars", true),
                securePrivate = prefs.flag("securePrivate", true),
                lockPrivateOnLeave = prefs.flag("lockPrivateOnLeave"),
                closePrivateOnLeave = prefs.flag("closePrivateOnLeave", false),
                privateNotification = prefs.flag("privateNotification", true),
                soundEnabled = prefs.flag("soundEnabled", true),
                soundLimiter = prefs.flag("soundLimiter", true),
                soundCrossfeed = prefs.flag("soundCrossfeed", false),
                stereoWidth = prefs.optInt("stereoWidth", 100).coerceIn(0, 150),
                soundPreamp = prefs.optInt("soundPreamp").coerceIn(-12, 6),
                rememberEqualizer = prefs.flag("rememberEqualizer", true),
                soundCompareToggle = prefs.flag("soundCompareToggle", false),
                autoUpdate = prefs.flag("autoUpdate", true),
                updatesWiFi = prefs.flag("updatesWiFi", true),
                tabList = prefs.flag("tabList", false),
                desktopByDefault = prefs.flag("desktopByDefault", false),
                openNextToCurrent = prefs.flag("openNextToCurrent", false),
                confirmCloseMany = prefs.flag("confirmCloseMany", true),
                blockPopups = prefs.flag("blockPopups", true),
                shieldsEnabled = prefs.flag("shieldsEnabled", true),
                blockTrackers = prefs.flag("blockTrackers", true),
                stripTracking = prefs.flag("stripTracking", true),
                httpsFirst = prefs.flag("httpsFirst", true),
                blockThirdParty = prefs.flag("blockThirdParty", true),
                showDownloadNotifications = prefs.flag("showDownloadNotifications", true),
                askDownloads = prefs.flag("askDownloads", false),
                zoomEnabled = prefs.flag("zoomEnabled", true),
                defaultZoom = if (hasPageZoom) prefs.optInt("defaultZoom", 100).coerceIn(50, 300) else 100,
                motion = choice(prefs.text("motion", 32), MotionMode.System),
                toolbar = if (stockToolbar) ToolbarSlot.default else ToolbarSlot.normalize(storedToolbar.orEmpty()),
                tiles = prefs.names<PanelTile>("tiles") ?: PanelTile.default,
                sites = readSites(prefs.optJSONObject("sites"), hasPageZoom),
                compactChrome = prefs.flag("compactChrome", false),
                glassIntensity = prefs.optInt("glassIntensity", 50).coerceIn(0, 100),
                reduceGlass = prefs.flag("reduceGlass", false),
                hiddenMenuActions = readMenuIds(prefs.optJSONArray("hiddenMenuActions"), 64).toSet(),
                pinnedMenuActions = readMenuIds(prefs.optJSONArray("pinnedMenuActions"), 6),
                smartMenuOrder = prefs.flag("smartMenuOrder", false),
                menuActionCounts = readMenuCounts(prefs.optJSONObject("menuActionCounts")),
                aggressiveShields = prefs.flag("aggressiveShields", false),
                hiddenQuickSettings = readMenuIds(prefs.optJSONArray("hiddenQuickSettings"), 12).toSet()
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
            session = state.optJSONObject("session")?.let(::decodeSession),
            pendingUpdate = state.optJSONObject("pendingUpdate")?.let { item ->
                val code = item.optLong("versionCode")
                if (code <= 0) null else item.optJSONObject("session")?.let(::decodeSession)?.let { PendingUpdateSession(code, it) }
            }
        )
    }

    private fun readMenuIds(values: JSONArray?, limit: Int): List<String> {
        if (values == null) return emptyList()
        return (0 until minOf(values.length(), limit)).mapNotNull { index ->
            (values.opt(index) as? String)?.takeIf { it.isNotBlank() && it.length <= 100 }
        }.distinct()
    }

    private fun readMenuCounts(values: JSONObject?): Map<String, Int> {
        if (values == null) return emptyMap()
        return values.keys().asSequence().take(64).filter { it.length <= 100 }
            .associateWith { values.optInt(it, 0).coerceIn(0, 10_000) }
    }

    private fun readHosts(hosts: JSONArray?): Set<String> = buildSet {
        if (hosts == null) return@buildSet
        repeat(minOf(hosts.length(), 5000)) { index ->
            val host = hosts.optString(index)
            if (host.matches(Regex("[a-z0-9.-]{1,253}")) && isWebAddress("https://$host/")) add(host)
        }
    }

    private fun readPresets(presets: JSONObject?): Map<String, List<Int>> = buildMap {
        if (presets == null) return@buildMap
        for (name in presets.keys().asSequence().take(24)) {
            if (name.isBlank() || name.length > 40) continue
            val bands = presets.optJSONArray(name) ?: continue
            if (bands.length() == 10) put(name, List(10) { bands.optInt(it).coerceIn(-12, 12) })
        }
    }

    private fun readSites(sites: JSONObject?, hasPageZoom: Boolean): Map<String, SitePreferences> = buildMap {
        if (sites == null) return@buildMap
        for (host in sites.keys().asSequence().take(250)) {
            if (host.isBlank() || host.length > 253 || !isWebAddress("https://$host/")) continue
            val rule = sites.optJSONObject(host) ?: continue
            val allowed = rule.optJSONArray("allowed")
            put(
                host,
                SitePreferences(
                    shields = rule.opt("shields") as? Boolean,
                    trackers = rule.opt("trackers") as? Boolean,
                    trackingParameters = rule.opt("trackingParameters") as? Boolean,
                    https = rule.opt("https") as? Boolean,
                    thirdPartyCookies = rule.opt("thirdPartyCookies") as? Boolean,
                    desktop = rule.opt("desktop") as? Boolean,
                    zoom = (rule.opt("zoom") as? Int)?.takeIf { hasPageZoom && it in 50..300 },
                    muted = rule.flag("muted"),
                    equalizer = rule.flag("equalizer"),
                    bands = List(10) { index -> (rule.optJSONArray("bands")?.opt(index) as? Int ?: 0).coerceIn(-12, 12) },
                    allowedDomains = (0 until (allowed?.length() ?: 0))
                        .mapNotNull { allowed?.opt(it) as? String }
                        .filter { it.length <= 253 && isWebAddress("https://$it/") }.toSet(),
                    aggressive = rule.opt("aggressive") as? Boolean,
                    blockScripts = rule.flag("blockScripts")
                )
            )
        }
    }

    private inline fun <reified T : Enum<T>> JSONObject.names(key: String): List<T>? {
        val array = optJSONArray(key) ?: return null
        return (0 until minOf(array.length(), 32)).mapNotNull { i ->
            enumValues<T>().find { it.name == array.optString(i) }
        }.distinct()
    }

    private fun decodeSession(session: JSONObject): SavedSession? {
        val tabs = session.entries("tabs", MAX_SAVED_TABS) { tab ->
            val id = tab.id() ?: return@entries null
            val url = if (tab.has("url")) tab.url() ?: return@entries null else null
            SavedTab(id, url, tab.title(url.orEmpty()), tab.flag("pin"), tab.optLong("used").coerceAtLeast(0), tab.text("group", 40).trim().ifBlank { null })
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
