package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoPalette

@Composable
internal fun SettingsShortcuts(
    preferences: Preferences,
    showUpdates: Boolean,
    showStart: Boolean,
    updateAvailable: Boolean,
    onEngine: () -> Unit,
    onStart: () -> Unit,
    onUpdates: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    val config = LocalConfiguration.current
    val stacked = config.screenWidthDp / config.fontScale < if (showUpdates) 344 else 230
    SettingsGlassPanel(Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 6.dp), RoundedCornerShape(24.dp)) {
        val actions: @Composable (Modifier) -> Unit = { item ->
            if (showUpdates) {
                ShortcutTile(item.semantics { if (updateAvailable) stateDescription = "Update available" }, stringResource(R.string.extra_section_updates), stacked, onUpdates) {
                    Box {
                        DinoGlyph(Glyph.Reload, colors.primary)
                        if (updateAvailable) {
                            Box(Modifier.align(Alignment.TopEnd).size(8.dp).background(colors.primary, GlassTokens.capsule))
                        }
                    }
                }
                if (!stacked) ShortcutDivider()
            }
            ShortcutTile(item.semantics { stateDescription = preferences.engine.label }, stringResource(R.string.pref_general_engine_title), stacked, onEngine) {
                SearchEngineMark(preferences.engine)
            }
            if (showStart) {
                if (!stacked) ShortcutDivider()
                val label = stringResource(R.string.rev_start_customize)
                ShortcutTile(item.semantics { contentDescription = label }, if (stacked) label else "Customize", stacked, onStart) {
                    DinoGlyph(Glyph.Home, colors.primary)
                }
            }
        }
        if (stacked) {
            Column(Modifier.fillMaxWidth()) { actions(Modifier.fillMaxWidth()) }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) { actions(Modifier.weight(1f)) }
        }
    }
}

@Composable
private fun ShortcutDivider() {
    Box(Modifier.width(1.dp).height(36.dp).background(MaterialTheme.colorScheme.onSurface.copy(alpha = .12f)))
}

@Composable
private fun ShortcutTile(modifier: Modifier, title: String, stacked: Boolean, action: () -> Unit, icon: @Composable () -> Unit) {
    val target = modifier.clickable(role = Role.Button, onClick = action)
    if (stacked) {
        Row(
            target.heightIn(min = 52.dp).padding(horizontal = 18.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            icon()
            Text(title, style = MaterialTheme.typography.titleSmall)
        }
    } else {
        Column(
            target.padding(horizontal = 6.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            icon()
            Text(title, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
        }
    }
}

@Composable
internal fun SettingsGroupRow(id: String, title: String, preferences: Preferences, open: () -> Unit, reset: () -> Unit) {
    val subtitle = when (id) {
        "appearance" -> {
            val finish = if (preferences.reduceGlass || preferences.theme == BrowserTheme.HighContrast) "Solid" else "${preferences.glassIntensity}% glass"
            "${preferences.theme.title} · ${preferences.layout.name} · $finish"
        }
        "shields" -> if (preferences.shieldsEnabled) "${preferences.shieldsLevel.name} protection" else "Shields off"
        "sound" -> if (preferences.soundEnabled) "Equalizer on · ${preferences.soundOutput.name}" else "Equalizer off"
        "tabs" -> if (preferences.restoreTabs) "Restore open tabs on launch" else "Start with a new tab"
        else -> null
    }
    val colors = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().combinedClickable(role = Role.Button, onClick = open, onLongClick = reset)
            .heightIn(min = 58.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        SettingsGroupIcon(id)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            if (subtitle != null) {
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = colors.onSurface.copy(alpha = .76f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Icon(painterResource(R.drawable.settings_next), null, Modifier.size(18.dp), tint = colors.onSurface.copy(alpha = .6f))
    }
}

@Composable
private fun SettingsGroupIcon(id: String) {
    val image = when (id) {
        "shields" -> Glyph.Shield.image
        "site-settings" -> Glyph.Globe.image
        "downloads" -> Glyph.Download.image
        "storage" -> R.drawable.settings_storage
        "start-page" -> Glyph.Home.image
        "general" -> Glyph.Search.image
        "tabs" -> Glyph.Tabs.image
        "gestures" -> R.drawable.settings_gestures
        "sound" -> R.drawable.settings_sound
        "updates" -> Glyph.Reload.image
        "appearance" -> R.drawable.settings_palette
        "accessibility" -> R.drawable.settings_accessibility
        else -> R.drawable.settings_code
    }
    val palette = LocalDinoPalette.current
    val tone = when {
        palette.background == 0xff000000L -> Color(palette.accent)
        id in listOf("tabs", "appearance", "storage") -> if (palette.light) Color(0xff6646a4) else Color(0xffccbaff)
        id in listOf("sound", "general", "site-settings", "downloads") -> if (palette.light) Color(0xff175694) else Color(0xff9dceff)
        id in listOf("gestures", "accessibility") -> if (palette.light) Color(0xff91421e) else Color(0xffffbd99)
        else -> Color(palette.accent)
    }
    Box(Modifier.size(36.dp).background(tone.copy(alpha = .12f), RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
        Icon(painterResource(image), null, Modifier.size(21.dp), tint = tone)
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
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    chips.forEach { key ->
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
                if ("intensity" in shown) {
                    GlassIntensityControl(preferences, change, Modifier.padding(horizontal = 8.dp), showTitle = true)
                }
            }
        }
    }
}
