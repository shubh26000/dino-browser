package com.shubh26000.dinobrowser.browser

import androidx.annotation.StringRes
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.ShieldsLevel
import com.shubh26000.dinobrowser.data.ToolbarSlot
import com.shubh26000.dinobrowser.data.withShuffle

internal enum class SettingCommand { Toolbar, Tiles, Menu, GlassCatalog, DefaultBrowser, Downloads, History, Reset, About, Security, Extensions, Filters, Permissions, ClearCurves, Sites, Storage, Updates, AndroidNotifications, Start, GestureSetup, Diagnostics, Presets }

internal sealed interface SettingControl {
    data object Information : SettingControl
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
    val group: String get() = when {
        section == "general" && id in setOf("startup", "external-links") -> "tabs"
        section == "private" -> "shields"
        section == "about" && id in setOf("diagnostics", "record-console", "glass-catalog") -> "developer"
        section == "about" || section == "updates" -> "updates"
        else -> section
    }
    val page: String get() = when (group) {
        "shields" -> when {
            section == "private" || id in setOf("keep-site-data", "persistent-cache", "third-party-cookies", "sites") -> "Site data and private browsing"
            id in setOf("custom-hosts", "filter-status") -> "Filter lists"
            id == "safe-browsing" -> "Safe Browsing"
            else -> "Shields"
        }
        "appearance" -> when (id) {
            "glass-intensity", "reduce-glass", "theme", "site-colors" -> "Theme and glass"
            "animations", "haptics" -> "Motion and feedback"
            else -> "Browser controls"
        }
        "tabs" -> if (section == "general") "Startup" else "Tabs"
        "updates" -> if (section == "updates") "Updates" else "About"
        else -> ""
    }
    val jumpAnchor: String get() = page.ifEmpty { group }
    val previewType: String? get() = group.takeIf { it in setOf("appearance", "shields", "sound", "gestures", "start-page") }
    val accessibilityLabel: Int get() = title
    val flavors = setOf("github", "play")
    fun modified(p: Preferences): Boolean = when (val c = control) {
        SettingControl.Information -> false
        is SettingControl.Toggle -> c.get(p) != c.get(Preferences())
        is SettingControl.Choice -> c.options.any { it.selected(p) != it.selected(Preferences()) }
        is SettingControl.Range -> c.get(p) != c.get(Preferences())
        is SettingControl.Command -> c.modified(p)
    }
    fun reset(p: Preferences): Preferences = when (val c = control) {
        SettingControl.Information -> p
        is SettingControl.Toggle -> c.set(p, c.get(Preferences()))
        is SettingControl.Choice -> c.options.first { it.selected(Preferences()) }.apply(p)
        is SettingControl.Range -> c.set(p, c.get(Preferences()))
        is SettingControl.Command -> c.reset(p)
    }
}

internal object SettingsRegistry {
    val clusters = linkedMapOf(
        "Browsing" to listOf("general", "tabs", "start-page", "gestures"),
        "Appearance and sound" to listOf("appearance", "sound", "accessibility"),
        "Privacy and data" to listOf("shields", "site-settings", "downloads", "storage"),
        "App" to listOf("updates", "developer")
    )
    val groups = linkedMapOf(
        "shields" to R.string.glass_group_privacy,
        "site-settings" to R.string.glass_group_site,
        "storage" to R.string.glass_group_data,
        "appearance" to R.string.prefs_section_appearance,
        "start-page" to R.string.prefs_section_start_page,
        "accessibility" to R.string.prefs_section_accessibility,
        "general" to R.string.glass_group_search,
        "tabs" to R.string.glass_group_tabs,
        "downloads" to R.string.prefs_section_downloads,
        "gestures" to R.string.glass_group_gestures,
        "sound" to R.string.extra_section_sound,
        "developer" to R.string.glass_group_developer,
        "updates" to R.string.glass_group_updates
    )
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
        "sound" to R.string.extra_section_sound,
        "private" to R.string.extra_section_private,
        "updates" to R.string.extra_section_updates,
        "about" to R.string.prefs_section_about
    )

    val entries = listOf(
        choice("appearance", "layout", R.string.glass_layout, R.string.glass_layout_summary, R.string.glass_layout_keywords, "compactChrome", Preferences::layout, Preferences::withLayout, BrowserLayout.entries, BrowserLayout::name),
        range("appearance", "glass-intensity", R.string.glass_intensity, R.string.glass_intensity_summary, R.string.glass_intensity, "glassIntensity", 0..100, Preferences::glassIntensity, { p, v -> p.copy(glassIntensity = v) }),
        toggle("appearance", "reduce-glass", R.string.glass_reduce, R.string.glass_reduce_summary, R.string.glass_reduce, "reduceGlass", Preferences::reduceGlass, { p, v -> p.copy(reduceGlass = v) }),
        command("appearance", "customize-menu", R.string.glass_custom_menu, R.string.glass_custom_menu_summary, R.string.glass_custom_menu, SettingCommand.Menu),
        command("about", "glass-catalog", R.string.glass_catalog, R.string.glass_catalog_summary, R.string.glass_catalog, SettingCommand.GlassCatalog),
        command("about", "default-browser", R.string.glass_default_browser, R.string.glass_default_browser_summary, R.string.glass_default_browser, SettingCommand.DefaultBrowser),
        choice("shields", "level", R.string.glass_shields_level, R.string.glass_shields_level_summary, R.string.glass_shields_level, "aggressiveShields", Preferences::shieldsLevel, Preferences::withShieldsLevel, ShieldsLevel.entries, ShieldsLevel::name),
        toggle("sound", "media-controls", R.string.rev_media_controls, R.string.rev_media_controls_summary, R.string.rev_media_controls, "mediaNotification", Preferences::mediaNotification, { p, v -> p.copy(mediaNotification = v) }),
        toggle("shields", "cosmetic", R.string.rev_cosmetic, R.string.rev_cosmetic_summary, R.string.rev_cosmetic, "cosmeticFiltering", Preferences::cosmeticFiltering, { p, v -> p.copy(cosmeticFiltering = v) }),
        toggle("about", "record-console", R.string.rev_console, R.string.rev_console_summary, R.string.rev_console, "recordConsole", Preferences::recordConsole, { p, v -> p.copy(recordConsole = v) }),
        command("start-page", "customize", R.string.rev_start_customize, R.string.rev_start_customize_summary, R.string.rev_start_customize, SettingCommand.Start),
        toggle("gestures", "page-navigation", R.string.rev_page_gestures, R.string.rev_page_gestures_summary, R.string.rev_page_gestures, "pageGestures", Preferences::pageGestures, { p, v -> p.copy(pageGestures = v) }),
        toggle("gestures", "invert", R.string.rev_invert_gestures, R.string.rev_invert_gestures_summary, R.string.rev_invert_gestures, "invertGestures", Preferences::invertGestures, { p, v -> p.copy(invertGestures = v) }),
        range("gestures", "distance", R.string.rev_gesture_distance, R.string.rev_gesture_distance_summary, R.string.rev_gesture_distance, "gestureDistance", 36..144, Preferences::gestureDistance, { p, v -> p.copy(gestureDistance = v) }),
        command("gestures", "setup", R.string.rev_gesture_setup, R.string.rev_gesture_setup_summary, R.string.rev_gesture_setup, SettingCommand.GestureSetup),
        toggle("gestures", "mouse-buttons", R.string.rev_mouse_history, R.string.rev_mouse_history_summary, R.string.rev_mouse_history, "mouseHistory", Preferences::mouseHistory, { p, v -> p.copy(mouseHistory = v) }),
        toggle("gestures", "horizontal-wheel", R.string.rev_horizontal_wheel, R.string.rev_horizontal_wheel_summary, R.string.rev_horizontal_wheel, "horizontalWheel", Preferences::horizontalWheel, { p, v -> p.copy(horizontalWheel = v) }),
        toggle("gestures", "pull-refresh", R.string.rev_pull_refresh, R.string.rev_pull_refresh_summary, R.string.rev_pull_refresh, "pullRefresh", Preferences::pullRefresh, { p, v -> p.copy(pullRefresh = v) }),
        toggle("site-settings", "ask-for-media", R.string.rev_ask_media, R.string.rev_ask_media_summary, R.string.rev_ask_media, "askForMedia", Preferences::askForMedia, { p, v -> p.copy(askForMedia = v) }),
        command("shields", "security", R.string.security_tools, R.string.security_tools_summary, R.string.security_tools_keywords, SettingCommand.Security),
        toggle("shields", "safe-browsing", R.string.rev_safe_browsing, R.string.rev_safe_browsing_summary, R.string.rev_safe_browsing, "safeBrowsing", Preferences::safeBrowsing, { p, v -> p.copy(safeBrowsing = v) }),
        toggle("shields", "custom-hosts", R.string.rev_custom_hosts, R.string.rev_custom_hosts_summary, R.string.rev_custom_hosts, "customHostsEnabled", Preferences::customHostsEnabled, { p, v -> p.copy(customHostsEnabled = v) }),
        command("sound", "profiles", R.string.rev_sound_profiles, R.string.rev_sound_profiles_summary, R.string.rev_sound_profiles, SettingCommand.Presets),
        toggle("sound", "background", R.string.rev_sound_background, R.string.rev_sound_background_summary, R.string.rev_sound_background, "soundBackground", Preferences::soundBackground, { p, v -> p.copy(soundBackground = v) }),
        toggle("sound", "pip", R.string.rev_sound_pip, R.string.rev_sound_pip_summary, R.string.rev_sound_pip, "pictureInPicture", Preferences::pictureInPicture, { p, v -> p.copy(pictureInPicture = v) }),
        command("about", "diagnostics", R.string.rev_diagnostics, R.string.rev_diagnostics_summary, R.string.rev_diagnostics, SettingCommand.Diagnostics),
        toggle(
            "private",
            "notification",
            R.string.extra_private_notification_title,
            R.string.extra_private_notification_summary,
            R.string.extra_private_notification_keywords,
            "privateNotification",
            Preferences::privateNotification,
            { p, value -> p.copy(privateNotification = value) }
        ),
        command(
            "private",
            "notification-permission",
            R.string.extra_private_permission_title,
            R.string.extra_private_permission_summary,
            R.string.extra_private_permission_keywords,
            SettingCommand.AndroidNotifications
        ),
        toggle(
            "sound",
            "enabled",
            R.string.extra_sound_enabled_title,
            R.string.extra_sound_enabled_summary,
            R.string.extra_sound_enabled_keywords,
            "soundEnabled",
            Preferences::soundEnabled,
            { p, v -> p.copy(soundEnabled = v) }
        ),
        toggle(
            "sound",
            "limiter",
            R.string.extra_sound_limiter_title,
            R.string.extra_sound_limiter_summary,
            R.string.extra_sound_limiter_keywords,
            "soundLimiter",
            Preferences::soundLimiter,
            { p, v -> p.copy(soundLimiter = v) }
        ),
        toggle("sound", "crossfeed", R.string.pref_crossfeed_title, R.string.pref_crossfeed_summary, R.string.pref_crossfeed_keywords, "soundCrossfeed", Preferences::soundCrossfeed, { p, v -> p.copy(soundCrossfeed = v) }),
        range("sound", "width", R.string.pref_width_title, R.string.pref_width_summary, R.string.pref_width_keywords, "stereoWidth", 0..150, Preferences::stereoWidth, { p, v -> p.copy(stereoWidth = v) }),
        range(
            "sound", "preamp", R.string.extra_sound_preamp_title, R.string.extra_sound_preamp_summary, R.string.extra_sound_preamp_keywords,
            "soundPreamp", -12..6, Preferences::soundPreamp, { p, v -> p.copy(soundPreamp = v) }
        ),
        toggle(
            "sound",
            "remember",
            R.string.extra_sound_remember_title,
            R.string.extra_sound_remember_summary,
            R.string.extra_sound_remember_keywords,
            "rememberEqualizer",
            Preferences::rememberEqualizer,
            { p, v -> p.copy(rememberEqualizer = v) }
        ),
        toggle(
            "sound",
            "compare",
            R.string.extra_sound_compare_title,
            R.string.extra_sound_compare_summary,
            R.string.extra_sound_compare_keywords,
            "soundCompareToggle",
            Preferences::soundCompareToggle,
            { p, v -> p.copy(soundCompareToggle = v) }
        ),
        command(
            "sound",
            "clear-curves",
            R.string.extra_sound_clear_curves_title,
            R.string.extra_sound_clear_curves_summary,
            R.string.extra_sound_clear_curves_keywords,
            SettingCommand.ClearCurves
        ),
        toggle(
            "private",
            "secure",
            R.string.extra_private_secure_title,
            R.string.extra_private_secure_summary,
            R.string.extra_private_secure_keywords,
            "securePrivate",
            Preferences::securePrivate,
            { p, v -> p.copy(securePrivate = v) }
        ),
        toggle(
            "private",
            "lock-private",
            R.string.security_lock_title,
            R.string.security_lock_detail,
            R.string.security_lock_title,
            "lockPrivateOnLeave",
            Preferences::lockPrivateOnLeave,
            { p, v -> p.copy(lockPrivateOnLeave = v) }
        ),
        toggle(
            "private",
            "close-on-leave",
            R.string.extra_private_close_on_leave_title,
            R.string.extra_private_close_on_leave_summary,
            R.string.extra_private_close_on_leave_keywords,
            "closePrivateOnLeave",
            Preferences::closePrivateOnLeave,
            { p, v -> p.copy(closePrivateOnLeave = v) }
        ),
        command(
            "site-settings",
            "manage",
            R.string.extra_site_settings_manage_title,
            R.string.extra_site_settings_manage_summary,
            R.string.extra_site_settings_manage_keywords,
            SettingCommand.Sites
        ),
        command(
            "storage",
            "manage",
            R.string.extra_storage_manage_title,
            R.string.extra_storage_manage_summary,
            R.string.extra_storage_manage_keywords,
            SettingCommand.Storage
        ),
        command(
            "updates",
            "check",
            R.string.extra_updates_check_title,
            R.string.extra_updates_check_summary,
            R.string.extra_updates_check_keywords,
            SettingCommand.Updates
        ),
        toggle(
            "updates",
            "download-automatically",
            R.string.extra_updates_download_automatically_title,
            R.string.extra_updates_download_automatically_summary,
            R.string.extra_updates_download_automatically_keywords,
            "autoUpdate",
            Preferences::autoUpdate,
            { p, v -> p.copy(autoUpdate = v) }
        ),
        toggle(
            "updates",
            "wifi",
            R.string.extra_updates_wifi_title,
            R.string.extra_updates_wifi_summary,
            R.string.extra_updates_wifi_keywords,
            "updatesWiFi",
            Preferences::updatesWiFi,
            { p, v -> p.copy(updatesWiFi = v) }
        ),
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
        toggle("start-page", "shuffle", R.string.pref_shuffle_title, R.string.pref_shuffle_summary, R.string.pref_shuffle_keywords, "shufflePhotos", Preferences::shufflePhotos, { p, v -> p.withShuffle(v) }),
        toggle("start-page", "clock", R.string.pref_start_page_clock_title, R.string.pref_start_page_clock_summary, R.string.pref_start_page_clock_words, "showClock", Preferences::showClock, { p, v -> p.copy(showClock = v) }),
        toggle("start-page", "clock-format", R.string.pref_start_page_clock_format_title, R.string.pref_start_page_clock_format_summary, R.string.pref_start_page_clock_format_words, "clock24", Preferences::clock24, { p, v -> p.copy(clock24 = v) }, Preferences::showClock),
        toggle("start-page", "date", R.string.pref_start_page_date_title, R.string.pref_start_page_date_summary, R.string.pref_start_page_date_words, "showDate", Preferences::showDate, { p, v -> p.copy(showDate = v) }, Preferences::showClock),
        toggle("start-page", "seconds", R.string.pref_start_page_seconds_title, R.string.pref_start_page_seconds_summary, R.string.pref_start_page_seconds_words, "showSeconds", Preferences::showSeconds, { p, v -> p.copy(showSeconds = v) }, Preferences::showClock),
        toggle("start-page", "search-box", R.string.pref_start_page_search_box_title, R.string.pref_start_page_search_box_summary, R.string.pref_start_page_search_box_words, "showSearchBox", Preferences::showSearchBox, { p, v -> p.copy(showSearchBox = v) }),
        toggle("start-page", "shortcuts", R.string.pref_start_page_shortcuts_title, R.string.pref_start_page_shortcuts_summary, R.string.pref_start_page_shortcuts_words, "showShortcuts", Preferences::showShortcuts, { p, v -> p.copy(showShortcuts = v) }),
        toggle("start-page", "privacy-activity", R.string.prefs_start_privacy, R.string.prefs_start_privacy_summary, R.string.prefs_start_privacy, "startWidgets", Preferences::startWidgets, { p, v -> p.copy(startWidgets = v) }),
        choice("appearance", "theme", R.string.pref_appearance_theme_title, R.string.pref_appearance_theme_summary, R.string.pref_appearance_theme_words, "theme", Preferences::theme, { p, v -> p.copy(theme = v) }, BrowserTheme.entries, BrowserTheme::title),
        toggle("appearance", "address-position", R.string.pref_appearance_address_position_title, R.string.pref_appearance_address_position_summary, R.string.pref_appearance_address_position_words, "bottomAddressBar", Preferences::bottomAddressBar, { p, v -> p.withLayout(if (v) BrowserLayout.Bottom else BrowserLayout.Classic) }),
        command("appearance", "toolbar", R.string.glass_toolbar_shortcut, R.string.glass_toolbar_shortcut_summary, R.string.pref_appearance_toolbar_words, SettingCommand.Toolbar),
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
        Setting("tabs", "session-cap", R.string.pref_tabs_session_cap_title, R.string.pref_tabs_session_cap_summary, R.string.pref_tabs_session_cap_words, null, SettingControl.Information),
        toggle("shields", "enabled", R.string.pref_shields_enabled_title, R.string.pref_shields_enabled_summary, R.string.pref_shields_enabled_words, "shieldsEnabled", Preferences::shieldsEnabled, { p, v -> p.copy(shieldsEnabled = v) }),
        toggle("shields", "ads-and-trackers", R.string.pref_shields_ads_and_trackers_title, R.string.pref_shields_ads_and_trackers_summary, R.string.pref_shields_ads_and_trackers_words, "blockTrackers", Preferences::blockTrackers, { p, v -> p.copy(blockTrackers = v) }, Preferences::shieldsEnabled),
        toggle("shields", "tracking-parameters", R.string.pref_shields_tracking_parameters_title, R.string.pref_shields_tracking_parameters_summary, R.string.pref_shields_tracking_parameters_words, "stripTracking", Preferences::stripTracking, { p, v -> p.copy(stripTracking = v) }, Preferences::shieldsEnabled),
        toggle("shields", "https-first", R.string.pref_shields_https_first_title, R.string.pref_shields_https_first_summary, R.string.pref_shields_https_first_words, "httpsFirst", Preferences::httpsFirst, { p, v -> p.copy(httpsFirst = v) }, Preferences::shieldsEnabled),
        toggle("shields", "third-party-cookies", R.string.pref_shields_third_party_cookies_title, R.string.pref_shields_third_party_cookies_summary, R.string.pref_shields_third_party_cookies_words, "blockThirdParty", Preferences::blockThirdParty, { p, v -> p.copy(blockThirdParty = v) }, Preferences::shieldsEnabled),
        toggle("shields", "keep-site-data", R.string.pref_shields_keep_site_data_title, R.string.pref_shields_keep_site_data_summary, R.string.pref_shields_keep_site_data_words, "keepSiteData", Preferences::keepSiteData, { p, v -> p.copy(keepSiteData = v) }),
        toggle("shields", "persistent-cache", R.string.pref_shields_persistent_cache_title, R.string.pref_shields_persistent_cache_summary, R.string.pref_shields_persistent_cache_words, "persistCache", Preferences::persistCache, { p, v -> p.copy(persistCache = v) }),
        command("shields", "extensions", R.string.site_extensions, R.string.site_extensions_summary, R.string.site_extensions_keywords, SettingCommand.Extensions),
        command("shields", "filter-status", R.string.pref_shields_filter_status_title, R.string.pref_shields_filter_status_summary, R.string.pref_shields_filter_status_words, SettingCommand.Filters),
        toggle("site-settings", "desktop-default", R.string.pref_site_settings_desktop_default_title, R.string.pref_site_settings_desktop_default_summary, R.string.pref_site_settings_desktop_default_words, "desktopByDefault", Preferences::desktopByDefault, { p, v -> p.copy(desktopByDefault = v) }),
        command("site-settings", "permissions", R.string.pref_site_settings_permissions_title, R.string.pref_site_settings_permissions_summary, R.string.pref_site_settings_permissions_words, SettingCommand.Permissions),
        toggle("gestures", "swipe-panel", R.string.pref_gestures_swipe_panel_title, R.string.pref_gestures_swipe_panel_summary, R.string.pref_gestures_swipe_panel_words, "swipePanel", Preferences::swipePanel, { p, v -> p.copy(swipePanel = v) }),
        toggle("gestures", "swipe-tabs", R.string.pref_gestures_swipe_tabs_title, R.string.pref_gestures_swipe_tabs_summary, R.string.pref_gestures_swipe_tabs_words, "swipeTabs", Preferences::swipeTabs, { p, v -> p.copy(swipeTabs = v) }),
        toggle("gestures", "keyboard", R.string.pref_gestures_keyboard_title, R.string.pref_gestures_keyboard_summary, R.string.pref_gestures_keyboard_words, "keyboardShortcuts", Preferences::keyboardShortcuts, { p, v -> p.copy(keyboardShortcuts = v) }),
        toggle("downloads", "managed", R.string.managed_downloads, R.string.managed_downloads_summary, R.string.managed_downloads_keywords, "managedDownloads", Preferences::managedDownloads, { p, v -> p.copy(managedDownloads = v) }),
        toggle("downloads", "ask-downloads", R.string.pref_downloads_ask_downloads_title, R.string.pref_downloads_ask_downloads_summary, R.string.pref_downloads_ask_downloads_words, "askDownloads", Preferences::askDownloads, { p, v -> p.copy(askDownloads = v) }),
        toggle("downloads", "notifications", R.string.pref_downloads_notifications_title, R.string.pref_downloads_notifications_summary, R.string.pref_downloads_notifications_words, "showDownloadNotifications", Preferences::showDownloadNotifications, { p, v -> p.copy(showDownloadNotifications = v) }),
        command("downloads", "open", R.string.pref_downloads_open_title, R.string.pref_downloads_open_summary, R.string.pref_downloads_open_words, SettingCommand.Downloads),
        toggle("accessibility", "pinch-zoom", R.string.pref_accessibility_pinch_zoom_title, R.string.pref_accessibility_pinch_zoom_summary, R.string.pref_accessibility_pinch_zoom_words, "zoomEnabled", Preferences::zoomEnabled, { p, v -> p.copy(zoomEnabled = v) }),
        command("storage", "clear-history", R.string.pref_storage_clear_history_title, R.string.pref_storage_clear_history_summary, R.string.pref_storage_clear_history_words, SettingCommand.History),
        command("storage", "reset-settings", R.string.pref_storage_reset_settings_title, R.string.pref_storage_reset_settings_summary, R.string.pref_storage_reset_settings_words, SettingCommand.Reset),
        command("about", "version", R.string.pref_about_version_title, R.string.pref_about_version_summary, R.string.pref_about_version_words, SettingCommand.About)
    )

    fun find(path: String): Setting? = entries.firstOrNull { it.path == path }

    fun breadcrumb(entry: Setting, resolve: (Int) -> String): String = listOf(resolve(groups.getValue(entry.group)), entry.page).filter(String::isNotEmpty).joinToString(" › ")

    fun visible(entry: Setting, updates: Boolean, privateMode: Boolean, debug: Boolean = false): Boolean = (debug || entry.path != "about/glass-catalog") &&
        (updates || entry.section != "updates") &&
        (
            !privateMode ||
                (
                    entry.section !in setOf("updates", "storage", "downloads", "private") &&
                        entry.path !in setOf("start-page/customize", "site-settings/permissions", "sound/profiles", "sound/clear-curves", "site-settings/ask-for-media", "shields/safe-browsing", "about/diagnostics", "about/record-console", "about/default-browser", "sound/media-controls", "shields/filter-status", "shields/extensions")
                    )
            )

    fun search(query: String, resolve: (Int) -> String): List<Setting> = entries.mapNotNull { setting ->
        val title = resolve(setting.title)
        val searchable = listOf(title, resolve(setting.summary), resolve(setting.keywords), resolve(sections.getValue(setting.section)), breadcrumb(setting, resolve))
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
