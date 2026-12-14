package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.rememberGlassEngine
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoPalette

internal fun settingsSummary(id: String, preferences: Preferences, entries: List<Setting>, resolve: (Int) -> String): String = when (id) {
    "general" -> "Search with ${preferences.engine.label} · " + if (preferences.suggestions) "Suggestions on" else "Suggestions off"
    "appearance" -> "${preferences.theme.title} · ${preferences.layout.name} · ${preferences.glassIntensity}% glass"
    "tabs" -> if (preferences.restoreTabs) "Restore open tabs on launch" else "Start with a new tab"
    "shields" -> "${preferences.shieldsLevel.name} protection"
    "start-page" -> wallpaperLabels[preferences.wallpaper.ordinal]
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
    Card(Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 4.dp), shape = GlassTokens.sheet) {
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
        GlassSurface(Modifier.padding(horizontal = GlassTokens.margin), shape = GlassTokens.sheet) {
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
                    var value by remember(preferences.glassIntensity) { mutableStateOf(preferences.glassIntensity.toFloat()) }
                    Text(stringResource(R.string.glass_intensity) + " ${value.toInt()}%", Modifier.padding(start = 8.dp))
                    GlassSlider(value, { value = it }, Modifier.fillMaxWidth(), finish = { change { it.copy(glassIntensity = value.toInt()) } })
                }
            }
        }
    }
}

@Composable
internal fun SettingsPreview(section: String, preferences: Preferences, blocked: Int, command: (SettingCommand) -> Unit) {
    val palette = LocalDinoPalette.current
    val surface = Color(palette.surface)
    val base = Color(palette.background)
    val accent = Color(palette.accent)
    when (section) {
        "appearance", "start-page" -> {
            val engine = rememberGlassEngine()
            Box(
                Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 6.dp).height(128.dp)
                    .background(base, GlassTokens.sheet)
            ) {
                val source = Modifier.matchParentSize()
                Box(engine?.source(source) ?: source) {
                    val photo = if (section == "start-page") wallpaperImage(preferences.wallpaper) else null
                    if (photo == null) {
                        Box(Modifier.matchParentSize().background(Brush.linearGradient(listOf(surface, base, accent.copy(alpha = .55f))), GlassTokens.sheet))
                    } else {
                        Image(painterResource(photo), null, Modifier.matchParentSize(), contentScale = ContentScale.Crop)
                    }
                }
                val edge = if (section == "appearance" && preferences.bottomAddressBar) Alignment.BottomCenter else Alignment.TopCenter
                GlassSurface(Modifier.align(edge).padding(10.dp).fillMaxWidth(), engine = engine) {
                    Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(if (section == "appearance") preferences.layout.name else "Start page")
                        if (section == "appearance") preferences.toolbar.forEach { DinoGlyph(it.glyph(), MaterialTheme.colorScheme.onSurface) }
                    }
                }
            }
        }
        "shields", "sound" -> Card(Modifier.fillMaxWidth().padding(GlassTokens.margin), shape = GlassTokens.sheet) {
            Column(Modifier.fillMaxWidth().padding(12.dp)) {
                Text(if (section == "shields") "$blocked requests blocked this session" else "Equalizer · ${preferences.soundOutput.name}")
                if (section == "sound") {
                    val levels = preferences.customPresets.values.firstOrNull() ?: listOf(2, 3, 4, 2, 1, 0, 0, 1, 1, 2)
                    Canvas(Modifier.fillMaxWidth().height(36.dp)) {
                        levels.zipWithNext().forEachIndexed { index, (a, b) ->
                            val width = size.width / (levels.size - 1)
                            drawLine(accent, Offset(index * width, size.height * (.5f - a / 30f)), Offset((index + 1) * width, size.height * (.5f - b / 30f)), 2.dp.toPx())
                        }
                    }
                }
            }
        }
        "gestures" -> TextButton(onClick = { command(SettingCommand.GestureSetup) }, Modifier.padding(horizontal = DinoMetrics.gutter)) { Text("Open gesture practice") }
    }
}
