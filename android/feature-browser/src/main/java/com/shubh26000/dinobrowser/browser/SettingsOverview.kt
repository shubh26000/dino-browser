package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.Glyph

@Composable
internal fun SettingsShortcuts(
    preferences: Preferences,
    showUpdates: Boolean,
    updateAvailable: Boolean,
    onEngine: () -> Unit,
    onStart: () -> Unit,
    onUpdates: () -> Unit,
    modifiedCount: Int,
    onModified: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    Column(
        Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (showUpdates) {
                ShortcutTile(Modifier.weight(1f), stringResource(R.string.extra_section_updates), onUpdates) {
                    DinoGlyph(Glyph.Reload, colors.primary)
                    if (updateAvailable) Text("Ready", color = colors.primary, style = MaterialTheme.typography.labelMedium)
                }
            }
            ShortcutTile(Modifier.weight(1f), stringResource(R.string.pref_general_engine_title), onEngine) {
                SearchEngineMark(preferences.engine)
                Text(preferences.engine.label, style = MaterialTheme.typography.labelMedium, color = colors.primary)
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ShortcutTile(Modifier.weight(1f), stringResource(R.string.rev_start_customize), onStart) {
                WallpaperThumbnail(preferences.wallpaper, Modifier.size(38.dp, 26.dp).clip(RoundedCornerShape(8.dp)))
                if (preferences.shufflePhotos) Text("Shuffle", style = MaterialTheme.typography.labelMedium, color = colors.primary)
            }
            ShortcutTile(Modifier.weight(1f), stringResource(R.string.panel_modified), onModified) {
                DinoGlyph(Glyph.Menu, colors.primary)
                Text(modifiedCount.toString(), style = MaterialTheme.typography.titleMedium, color = colors.primary)
            }
        }
    }
}

@Composable
private fun ShortcutTile(modifier: Modifier, title: String, action: () -> Unit, icon: @Composable () -> Unit) {
    SettingsGlassPanel(modifier, RoundedCornerShape(20.dp)) {
        Column(
            Modifier.fillMaxWidth().heightIn(min = 94.dp).clickable(onClick = action).padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 28.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) { icon() }
            Text(title, style = MaterialTheme.typography.titleSmall)
        }
    }
}

internal fun settingsSummary(id: String, preferences: Preferences, entries: List<Setting>, resolve: (Int) -> String): String = when (id) {
    "general" -> "Search with ${preferences.engine.label} · " + if (preferences.suggestions) "Suggestions on" else "Suggestions off"
    "appearance" -> "${preferences.theme.title} · ${preferences.layout.name} · ${preferences.glassIntensity}% glass"
    "tabs" -> if (preferences.restoreTabs) "Restore open tabs on launch" else "Start with a new tab"
    "shields" -> "${preferences.shieldsLevel.name} protection"
    "start-page" -> if (preferences.shufflePhotos) "Shuffle photos" else wallpaperLabels[preferences.wallpaper.ordinal]
    "sound" -> if (preferences.soundEnabled) "Equalizer on · ${preferences.soundOutput.name}" else "Equalizer off"
    else -> entries.take(2).joinToString(" · ") { resolve(it.title) }
}

@Composable
internal fun SettingsGroupIcon(id: String) {
    val icon = when (id) {
        "shields" -> Glyph.Shield
        "site-settings" -> Glyph.Globe
        "storage", "downloads" -> Glyph.Download
        "start-page" -> Glyph.Home
        "general" -> Glyph.Search
        "tabs" -> Glyph.Tabs
        "gestures" -> Glyph.Back
        "sound" -> Glyph.Speaker
        "updates" -> Glyph.Reload
        else -> Glyph.Menu
    }
    val colors = MaterialTheme.colorScheme
    val tone = if (id in listOf("appearance", "general", "sound", "updates")) colors.primaryContainer else colors.secondaryContainer
    Box(Modifier.size(32.dp).background(tone, RoundedCornerShape(9.dp)), contentAlignment = Alignment.Center) {
        DinoGlyph(icon, colors.onPrimaryContainer)
    }
}

@Composable
internal fun SettingsCheckup(defaultBrowser: Boolean, updateAvailable: Boolean, webViewVersion: Int, preferences: Preferences, command: (SettingCommand) -> Unit) {
    var dismissed by rememberSaveable { mutableStateOf(false) }
    if (dismissed) return
    val checks = listOf(defaultBrowser, webViewVersion >= 110, preferences.pageGestures, !updateAvailable)
    SettingsGlassPanel(Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 4.dp)) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CircularProgressIndicator(progress = { checks.count { it } / checks.size.toFloat() }, Modifier.size(32.dp))
                Text("Setup and checkup", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                TextButton(onClick = { dismissed = true }) { Text("Dismiss") }
            }
            if (!defaultBrowser) TextButton(onClick = { command(SettingCommand.DefaultBrowser) }) { Text("Set default browser") }
            if (updateAvailable) TextButton(onClick = { command(SettingCommand.Updates) }) { Text("Update available") }
            if (!preferences.pageGestures) TextButton(onClick = { command(SettingCommand.GestureSetup) }) { Text("Try page gestures") }
            Text("Android System WebView ${if (webViewVersion > 0) webViewVersion else "unavailable"}", Modifier.padding(8.dp))
        }
    }
}

@Composable
internal fun SettingsQuickControls(preferences: Preferences, change: ((Preferences) -> Preferences) -> Unit, select: (String) -> Unit) {
    var editing by rememberSaveable { mutableStateOf(false) }
    val controls = listOf(
        "shields" to "Shields",
        "site-colors" to "Match site colors",
        "layout" to "Browser layout",
        "popups" to "Block popups",
        "site-data" to "Keep site data",
        "intensity" to stringResource(R.string.glass_intensity)
    )
    val labels = controls.toMap()
    val hidden = preferences.hiddenQuickSettings
    val shown = controls.filterNot { it.first in hidden }.map { it.first }
    Row(Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin), verticalAlignment = Alignment.CenterVertically) {
        Text("Quick settings", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        TextButton(onClick = { editing = !editing }) { Text(if (editing) "Done" else "Customize") }
    }
    if (editing) {
        controls.forEach { (key, label) ->
            FilterChip(key !in hidden, {
                change { p -> p.copy(hiddenQuickSettings = if (key in p.hiddenQuickSettings) p.hiddenQuickSettings - key else p.hiddenQuickSettings + key) }
            }, { Text(label) }, Modifier.padding(horizontal = GlassTokens.margin))
        }
    } else {
        val chips = shown - "intensity"
        SettingsGlassPanel(Modifier.padding(horizontal = GlassTokens.margin)) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 8.dp)) {
                chips.chunked(3).forEach { row ->
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.forEach { key ->
                            val active = when (key) {
                                "shields" -> preferences.shieldsEnabled
                                "site-colors" -> preferences.matchSiteColors
                                "layout" -> preferences.layout != BrowserLayout.Classic
                                "popups" -> preferences.blockPopups
                                else -> preferences.keepSiteData
                            }
                            FilterChip(active, {
                                if (key == "layout") {
                                    select("appearance")
                                } else {
                                    change { p ->
                                        when (key) {
                                            "shields" -> p.copy(shieldsEnabled = !p.shieldsEnabled)
                                            "site-colors" -> p.copy(matchSiteColors = !p.matchSiteColors)
                                            "popups" -> p.copy(blockPopups = !p.blockPopups)
                                            else -> p.copy(keepSiteData = !p.keepSiteData)
                                        }
                                    }
                                }
                            }, { Text(labels.getValue(key)) })
                        }
                    }
                }
                if ("intensity" in shown) {
                    GlassIntensityControl(preferences, change, Modifier.padding(horizontal = 8.dp), showTitle = true)
                }
            }
        }
    }
}
