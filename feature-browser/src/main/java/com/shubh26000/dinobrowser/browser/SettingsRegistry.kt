package com.shubh26000.dinobrowser.browser

import androidx.annotation.StringRes
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.ToolbarSlot

internal enum class SettingCommand { Toolbar, Tiles, Downloads, History, Reset, About, Session, Filters, Permissions }

internal sealed interface SettingControl {
    data class Toggle(val get: (Preferences) -> Boolean, val set: (Preferences, Boolean) -> Preferences) : SettingControl
    data class Choice(val options: List<Option>) : SettingControl {
        data class Option(val label: String, val selected: (Preferences) -> Boolean, val apply: (Preferences) -> Preferences)
    }
    data class Range(val bounds: IntRange, val get: (Preferences) -> Int, val set: (Preferences, Int) -> Preferences) : SettingControl
    data class Command(
        val value: SettingCommand,
        val modified: (Preferences) -> Boolean = { false },
        val reset: (Preferences) -> Preferences = { it }
    ) : SettingControl
}

internal data class Setting(
    val section: String,
    val id: String,
    @StringRes val title: Int,
    @StringRes val summary: Int,
    @StringRes val keywords: Int,
    val storageKey: String?,
    val control: SettingControl,
    val enabled: (Preferences) -> Boolean = { true }
) {
    val path: String get() = section + "/" + id
    val accessibilityLabel: Int get() = title
    val flavors = setOf("github", "play")
    fun modified(p: Preferences): Boolean = when (val c = control) {
        is SettingControl.Toggle -> c.get(p) != c.get(Preferences())
        is SettingControl.Choice -> c.options.any { it.selected(p) != it.selected(Preferences()) }
        is SettingControl.Range -> c.get(p) != c.get(Preferences())
        is SettingControl.Command -> c.modified(p)
    }
    fun reset(p: Preferences): Preferences = when (val c = control) {
        is SettingControl.Toggle -> c.set(p, c.get(Preferences()))
        is SettingControl.Choice -> c.options.first { it.selected(Preferences()) }.apply(p)
        is SettingControl.Range -> c.set(p, c.get(Preferences()))
        is SettingControl.Command -> c.reset(p)
    }
}

internal object SettingsRegistry {
    val sections = linkedMapOf(
        "general" to R.string.prefs_section_general,
        "start-page" to R.string.prefs_section_start_page,
        "appearance" to R.string.prefs_section_appearance,
        "tabs" to R.string.prefs_section_tabs,
        "shields" to R.string.prefs_section_shields,
        "site-settings" to R.string.prefs_section_site_settings,
        "gestures" to R.string.prefs_section_gestures,
        "downloads" to R.string.prefs_section_downloads,
        "accessibility" to R.string.prefs_section_accessibility,
        "storage" to R.string.prefs_section_storage,
        "about" to R.string.prefs_section_about
    )

    val entries = listOf(
        toggle(
            "appearance",
            "hide-toolbar",
            R.string.pref_appearance_hide_toolbar_title,
            R.string.pref_appearance_hide_toolbar_summary,
            R.string.pref_appearance_hide_toolbar_words,
            "hideToolbars",
            Preferences::hideToolbars,
            { p, v -> p.copy(hideToolbars = v) }
        ),
        choice("general", "engine", R.string.pref_general_engine_title, R.string.pref_general_engine_summary, R.string.pref_general_engine_words, "engine", Preferences::engine, { p, v -> p.copy(engine = v) }, SearchEngine.entries, SearchEngine::label),
        toggle("general", "suggestions", R.string.pref_general_suggestions_title, R.string.pref_general_suggestions_summary, R.string.pref_general_suggestions_words, "suggestions", Preferences::suggestions, { p, v -> p.copy(suggestions = v) }),
        toggle("general", "address-display", R.string.pref_general_address_display_title, R.string.pref_general_address_display_summary, R.string.pref_general_address_display_words, "fullAddress", Preferences::fullAddress, { p, v -> p.copy(fullAddress = v) }),
        toggle("general", "startup", R.string.pref_general_startup_title, R.string.pref_general_startup_summary, R.string.pref_general_startup_words, "restoreTabs", Preferences::restoreTabs, { p, v -> p.copy(restoreTabs = v) }),
        toggle("general", "external-links", R.string.pref_general_external_links_title, R.string.pref_general_external_links_summary, R.string.pref_general_external_links_words, "externalNewTab", Preferences::externalNewTab, { p, v -> p.copy(externalNewTab = v) }),
        toggle("start-page", "clock", R.string.pref_start_page_clock_title, R.string.pref_start_page_clock_summary, R.string.pref_start_page_clock_words, "showClock", Preferences::showClock, { p, v -> p.copy(showClock = v) }),
        toggle("start-page", "clock-format", R.string.pref_start_page_clock_format_title, R.string.pref_start_page_clock_format_summary, R.string.pref_start_page_clock_format_words, "clock24", Preferences::clock24, { p, v -> p.copy(clock24 = v) }, Preferences::showClock),
        toggle("start-page", "date", R.string.pref_start_page_date_title, R.string.pref_start_page_date_summary, R.string.pref_start_page_date_words, "showDate", Preferences::showDate, { p, v -> p.copy(showDate = v) }, Preferences::showClock),
        toggle("start-page", "seconds", R.string.pref_start_page_seconds_title, R.string.pref_start_page_seconds_summary, R.string.pref_start_page_seconds_words, "showSeconds", Preferences::showSeconds, { p, v -> p.copy(showSeconds = v) }, Preferences::showClock),
        toggle("start-page", "search-box", R.string.pref_start_page_search_box_title, R.string.pref_start_page_search_box_summary, R.string.pref_start_page_search_box_words, "showSearchBox", Preferences::showSearchBox, { p, v -> p.copy(showSearchBox = v) }),
        toggle("start-page", "shortcuts", R.string.pref_start_page_shortcuts_title, R.string.pref_start_page_shortcuts_summary, R.string.pref_start_page_shortcuts_words, "showShortcuts", Preferences::showShortcuts, { p, v -> p.copy(showShortcuts = v) }),
        choice("appearance", "theme", R.string.pref_appearance_theme_title, R.string.pref_appearance_theme_summary, R.string.pref_appearance_theme_words, "theme", Preferences::theme, { p, v -> p.copy(theme = v) }, BrowserTheme.entries, BrowserTheme::title),
        toggle("appearance", "address-position", R.string.pref_appearance_address_position_title, R.string.pref_appearance_address_position_summary, R.string.pref_appearance_address_position_words, "bottomAddressBar", Preferences::bottomAddressBar, { p, v -> p.copy(bottomAddressBar = v) }),
        command("appearance", "toolbar", R.string.pref_appearance_toolbar_title, R.string.pref_appearance_toolbar_summary, R.string.pref_appearance_toolbar_words, SettingCommand.Toolbar),
        command("appearance", "panel-tiles", R.string.pref_appearance_panel_tiles_title, R.string.pref_appearance_panel_tiles_summary, R.string.pref_appearance_panel_tiles_words, SettingCommand.Tiles),
        choice("appearance", "animations", R.string.pref_appearance_animations_title, R.string.pref_appearance_animations_summary, R.string.pref_appearance_animations_words, "motion", Preferences::motion, { p, v -> p.copy(motion = v) }, MotionMode.entries, MotionMode::name),
        toggle("appearance", "haptics", R.string.pref_appearance_haptics_title, R.string.pref_appearance_haptics_summary, R.string.pref_appearance_haptics_words, "haptic", Preferences::haptic, { p, v -> p.copy(haptic = v) }),
        toggle("appearance", "site-colors", R.string.pref_appearance_site_colors_title, R.string.pref_appearance_site_colors_summary, R.string.pref_appearance_site_colors_words, "matchSiteColors", Preferences::matchSiteColors, { p, v -> p.copy(matchSiteColors = v) }),
        toggle("appearance", "system-bars", R.string.pref_appearance_system_bars_title, R.string.pref_appearance_system_bars_summary, R.string.pref_appearance_system_bars_words, "tintSystemBars", Preferences::tintSystemBars, { p, v -> p.copy(tintSystemBars = v) }),
        toggle("appearance", "tab-layout", R.string.pref_appearance_tab_layout_title, R.string.pref_appearance_tab_layout_summary, R.string.pref_appearance_tab_layout_words, "tabList", Preferences::tabList, { p, v -> p.copy(tabList = v) }),
        range("appearance", "default-zoom", R.string.pref_appearance_default_zoom_title, R.string.pref_appearance_default_zoom_summary, R.string.pref_appearance_default_zoom_words, "defaultZoom", 50..300, Preferences::defaultZoom, { p, v -> p.copy(defaultZoom = v) }),
        toggle("tabs", "open-next", R.string.pref_tabs_open_next_title, R.string.pref_tabs_open_next_summary, R.string.pref_tabs_open_next_words, "openNextToCurrent", Preferences::openNextToCurrent, { p, v -> p.copy(openNextToCurrent = v) }),
        toggle("tabs", "confirm-close", R.string.pref_tabs_confirm_close_title, R.string.pref_tabs_confirm_close_summary, R.string.pref_tabs_confirm_close_words, "confirmCloseMany", Preferences::confirmCloseMany, { p, v -> p.copy(confirmCloseMany = v) }),
        toggle("tabs", "block-popups", R.string.pref_tabs_block_popups_title, R.string.pref_tabs_block_popups_summary, R.string.pref_tabs_block_popups_words, "blockPopups", Preferences::blockPopups, { p, v -> p.copy(blockPopups = v) }),
        command("tabs", "session-cap", R.string.pref_tabs_session_cap_title, R.string.pref_tabs_session_cap_summary, R.string.pref_tabs_session_cap_words, SettingCommand.Session),
        toggle("shields", "enabled", R.string.pref_shields_enabled_title, R.string.pref_shields_enabled_summary, R.string.pref_shields_enabled_words, "shieldsEnabled", Preferences::shieldsEnabled, { p, v -> p.copy(shieldsEnabled = v) }),
        toggle("shields", "ads-and-trackers", R.string.pref_shields_ads_and_trackers_title, R.string.pref_shields_ads_and_trackers_summary, R.string.pref_shields_ads_and_trackers_words, "blockTrackers", Preferences::blockTrackers, { p, v -> p.copy(blockTrackers = v) }, Preferences::shieldsEnabled),
        toggle("shields", "tracking-parameters", R.string.pref_shields_tracking_parameters_title, R.string.pref_shields_tracking_parameters_summary, R.string.pref_shields_tracking_parameters_words, "stripTracking", Preferences::stripTracking, { p, v -> p.copy(stripTracking = v) }, Preferences::shieldsEnabled),
        toggle("shields", "https-first", R.string.pref_shields_https_first_title, R.string.pref_shields_https_first_summary, R.string.pref_shields_https_first_words, "httpsFirst", Preferences::httpsFirst, { p, v -> p.copy(httpsFirst = v) }, Preferences::shieldsEnabled),
        toggle("shields", "third-party-cookies", R.string.pref_shields_third_party_cookies_title, R.string.pref_shields_third_party_cookies_summary, R.string.pref_shields_third_party_cookies_words, "blockThirdParty", Preferences::blockThirdParty, { p, v -> p.copy(blockThirdParty = v) }, Preferences::shieldsEnabled),
        toggle("shields", "keep-site-data", R.string.pref_shields_keep_site_data_title, R.string.pref_shields_keep_site_data_summary, R.string.pref_shields_keep_site_data_words, "keepSiteData", Preferences::keepSiteData, { p, v -> p.copy(keepSiteData = v) }),
        toggle("shields", "persistent-cache", R.string.pref_shields_persistent_cache_title, R.string.pref_shields_persistent_cache_summary, R.string.pref_shields_persistent_cache_words, "persistCache", Preferences::persistCache, { p, v -> p.copy(persistCache = v) }),
        command("shields", "filter-status", R.string.pref_shields_filter_status_title, R.string.pref_shields_filter_status_summary, R.string.pref_shields_filter_status_words, SettingCommand.Filters),
        toggle("site-settings", "desktop-default", R.string.pref_site_settings_desktop_default_title, R.string.pref_site_settings_desktop_default_summary, R.string.pref_site_settings_desktop_default_words, "desktopByDefault", Preferences::desktopByDefault, { p, v -> p.copy(desktopByDefault = v) }),
        command("site-settings", "permissions", R.string.pref_site_settings_permissions_title, R.string.pref_site_settings_permissions_summary, R.string.pref_site_settings_permissions_words, SettingCommand.Permissions),
        toggle("gestures", "swipe-panel", R.string.pref_gestures_swipe_panel_title, R.string.pref_gestures_swipe_panel_summary, R.string.pref_gestures_swipe_panel_words, "swipePanel", Preferences::swipePanel, { p, v -> p.copy(swipePanel = v) }),
        toggle("gestures", "swipe-tabs", R.string.pref_gestures_swipe_tabs_title, R.string.pref_gestures_swipe_tabs_summary, R.string.pref_gestures_swipe_tabs_words, "swipeTabs", Preferences::swipeTabs, { p, v -> p.copy(swipeTabs = v) }),
        toggle("gestures", "keyboard", R.string.pref_gestures_keyboard_title, R.string.pref_gestures_keyboard_summary, R.string.pref_gestures_keyboard_words, "keyboardShortcuts", Preferences::keyboardShortcuts, { p, v -> p.copy(keyboardShortcuts = v) }),
        toggle("downloads", "ask-downloads", R.string.pref_downloads_ask_downloads_title, R.string.pref_downloads_ask_downloads_summary, R.string.pref_downloads_ask_downloads_words, "askDownloads", Preferences::askDownloads, { p, v -> p.copy(askDownloads = v) }),
        toggle("downloads", "notifications", R.string.pref_downloads_notifications_title, R.string.pref_downloads_notifications_summary, R.string.pref_downloads_notifications_words, "showDownloadNotifications", Preferences::showDownloadNotifications, { p, v -> p.copy(showDownloadNotifications = v) }),
        command("downloads", "open", R.string.pref_downloads_open_title, R.string.pref_downloads_open_summary, R.string.pref_downloads_open_words, SettingCommand.Downloads),
        toggle("accessibility", "pinch-zoom", R.string.pref_accessibility_pinch_zoom_title, R.string.pref_accessibility_pinch_zoom_summary, R.string.pref_accessibility_pinch_zoom_words, "zoomEnabled", Preferences::zoomEnabled, { p, v -> p.copy(zoomEnabled = v) }),
        command("storage", "clear-history", R.string.pref_storage_clear_history_title, R.string.pref_storage_clear_history_summary, R.string.pref_storage_clear_history_words, SettingCommand.History),
        command("storage", "reset-settings", R.string.pref_storage_reset_settings_title, R.string.pref_storage_reset_settings_summary, R.string.pref_storage_reset_settings_words, SettingCommand.Reset),
        command("about", "version", R.string.pref_about_version_title, R.string.pref_about_version_summary, R.string.pref_about_version_words, SettingCommand.About)
    )

    fun find(path: String): Setting? = entries.firstOrNull { it.path == path }

    fun search(query: String, resolve: (Int) -> String): List<Setting> = entries.mapNotNull { setting ->
        val title = resolve(setting.title)
        val searchable = listOf(title, resolve(setting.summary), resolve(setting.keywords), resolve(sections.getValue(setting.section)))
        val score = relevance(query, title, searchable)
        if (score == 0) null else setting to score
    }.sortedByDescending { it.second }.map { it.first }

    fun relevance(query: String, title: String, texts: List<String>): Int {
        val tokens = query.trim().lowercase().split(Regex("\\s+")).filter(String::isNotEmpty)
        if (tokens.isEmpty()) return 1
        val corpus = texts.joinToString(" ").lowercase()
        val words = corpus.split(Regex("[^\\p{L}\\p{N}]+"))
        return tokens.sumOf { token ->
            when {
                title.contains(token, true) -> 4
                corpus.contains(token) -> 2
                token.length >= 4 && words.any { closeWord(token, it) } -> 1
                else -> return 0
            }
        }
    }

    private fun closeWord(a: String, b: String): Boolean {
        if (kotlin.math.abs(a.length - b.length) > 1) return false
        var i = 0
        var j = 0
        var differences = 0
        while (i < a.length && j < b.length) {
            if (a[i] == b[j]) {
                i++
                j++
                continue
            }
            if (++differences > 1) return false
            if (a.length >= b.length) i++
            if (b.length >= a.length) j++
        }
        return differences + (a.length - i) + (b.length - j) <= 1
    }

    private fun toggle(
        section: String,
        id: String,
        title: Int,
        summary: Int,
        words: Int,
        key: String,
        get: (Preferences) -> Boolean,
        set: (Preferences, Boolean) -> Preferences,
        enabled: (Preferences) -> Boolean = { true }
    ) = Setting(section, id, title, summary, words, key, SettingControl.Toggle(get, set), enabled)

    private fun <T> choice(
        section: String,
        id: String,
        title: Int,
        summary: Int,
        words: Int,
        key: String,
        get: (Preferences) -> T,
        set: (Preferences, T) -> Preferences,
        options: List<T>,
        label: (T) -> String
    ) = Setting(
        section,
        id,
        title,
        summary,
        words,
        key,
        SettingControl.Choice(options.map { option -> SettingControl.Choice.Option(label(option), { get(it) == option }, { set(it, option) }) })
    )

    private fun range(
        section: String,
        id: String,
        title: Int,
        summary: Int,
        words: Int,
        key: String,
        bounds: IntRange,
        get: (Preferences) -> Int,
        set: (Preferences, Int) -> Preferences
    ) = Setting(section, id, title, summary, words, key, SettingControl.Range(bounds, get, set))

    private fun command(section: String, id: String, title: Int, summary: Int, words: Int, command: SettingCommand): Setting = when (command) {
        SettingCommand.Toolbar -> Setting(
            section,
            id,
            title,
            summary,
            words,
            "toolbar",
            SettingControl.Command(command, { it.toolbar != ToolbarSlot.default }, { it.copy(toolbar = ToolbarSlot.default) })
        )
        SettingCommand.Tiles -> Setting(
            section,
            id,
            title,
            summary,
            words,
            "tiles",
            SettingControl.Command(command, { it.tiles != PanelTile.default }, { it.copy(tiles = PanelTile.default) })
        )
        else -> Setting(section, id, title, summary, words, null, SettingControl.Command(command))
    }
}
