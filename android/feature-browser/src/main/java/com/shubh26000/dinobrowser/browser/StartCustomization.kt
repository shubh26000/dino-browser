package com.shubh26000.dinobrowser.browser

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MAX_SHORTCUTS
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.Shortcut
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.data.defaultShortcuts
import com.shubh26000.dinobrowser.data.isWebAddress
import com.shubh26000.dinobrowser.ui.DinoMetrics
import java.util.UUID

@DrawableRes
internal fun wallpaperImage(wallpaper: StartWallpaper): Int? = when (wallpaper) {
    StartWallpaper.Theme -> null
    StartWallpaper.AlpineLake -> R.drawable.wallpaper_alpine_lake
    StartWallpaper.Waterfall -> R.drawable.wallpaper_waterfall
    StartWallpaper.DesertDusk -> R.drawable.wallpaper_desert_dusk
    StartWallpaper.MilkyWay -> R.drawable.wallpaper_milky_way
    StartWallpaper.PacificCoast -> R.drawable.wallpaper_pacific_coast
}

internal val wallpaperLabels = listOf("Dino theme", "Alpine Lake", "Forest Falls", "Desert Dusk", "Milky Way", "Pacific Coast")

internal fun wallpaperCredit(wallpaper: StartWallpaper): String? = when (wallpaper) {
    StartWallpaper.Theme -> null
    StartWallpaper.AlpineLake -> "Gregg M. Erickson"
    StartWallpaper.Waterfall -> "Basile Morin"
    StartWallpaper.DesertDusk -> "Z3lvs"
    StartWallpaper.MilkyWay -> "Anna Cirimele / NPS"
    StartWallpaper.PacificCoast -> "David Iliff"
}

@Composable
internal fun StartCustomization(
    data: BrowserData,
    preferences: ((Preferences) -> Preferences) -> Unit,
    shortcuts: ((List<Shortcut>) -> List<Shortcut>) -> Unit,
    restoreDefaults: () -> Unit,
    close: () -> Unit
) {
    var editing by remember { mutableStateOf<Shortcut?>(null) }
    val saved = data.shortcuts ?: defaultShortcuts
    OverlaySurface("Customize start page", data.preferences, Detent.Full, {}, close) {
        LazyColumn(Modifier.padding(horizontal = DinoMetrics.gutter)) {
            item { SettingsHeading("Wallpapers") }
            items(StartWallpaper.entries.chunked(2)) { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)) {
                    row.forEach { wallpaper ->
                        Column(Modifier.weight(1f)) {
                            wallpaperImage(wallpaper)?.let { res ->
                                Image(painterResource(res), null, Modifier.fillMaxWidth().height(82.dp), contentScale = ContentScale.Crop)
                            }
                            FilterChip(
                                data.preferences.wallpaper == wallpaper,
                                { preferences { it.copy(wallpaper = wallpaper) } },
                                label = { Text(wallpaperLabels[wallpaper.ordinal]) }
                            )
                        }
                    }
                }
            }
            item {
                Text(
                    "Photo credits: Gregg M. Erickson, Basile Morin, Z3lvs, Anna Cirimele / NPS, and David Iliff.",
                    modifier = Modifier.padding(vertical = DinoMetrics.compact)
                )
                FilterChip(data.preferences.showShortcuts, { preferences { it.copy(showShortcuts = !it.showShortcuts) } }, { Text("Show shortcuts") })
                FilterChip(data.preferences.startWidgets, { preferences { it.copy(startWidgets = !it.startWidgets) } }, { Text("Show privacy activity") })
                SettingsHeading("Shortcuts")
                Row {
                    Button(enabled = saved.size < MAX_SHORTCUTS, onClick = { editing = Shortcut(UUID.randomUUID().toString(), "", "") }) { Text("Add shortcut") }
                    TextButton(onClick = restoreDefaults) { Text("Restore defaults") }
                }
            }
            items(saved, key = Shortcut::id) { shortcut ->
                Row {
                    TextButton(onClick = { editing = shortcut }, modifier = Modifier.weight(1f)) { Text(shortcut.title) }
                    TextButton(onClick = { shortcuts { entries -> entries.filterNot { it.id == shortcut.id } } }) { Text("Remove " + shortcut.title) }
                }
            }
        }
    }
    editing?.let { entry ->
        ShortcutEditor(entry, shortcuts) { editing = null }
    }
}

@Composable
internal fun ShortcutEditor(entry: Shortcut, shortcuts: ((List<Shortcut>) -> List<Shortcut>) -> Unit, dismiss: () -> Unit) {
    var title by remember(entry) { mutableStateOf(entry.title) }
    var address by remember(entry) { mutableStateOf(entry.url) }
    val url = address.trim().let { if ("://" in it) it else "https://$it" }
    AlertDialog(
        onDismissRequest = dismiss,
        title = { Text(if (entry.url.isBlank()) "Add shortcut" else "Edit shortcut") },
        text = {
            Column {
                OutlinedTextField(title, { title = it.take(80) }, label = { Text("Shortcut name") }, singleLine = true)
                OutlinedTextField(address, { address = it.take(8192) }, label = { Text("Website address") }, singleLine = true)
            }
        },
        confirmButton = {
            Button(enabled = title.isNotBlank() && isWebAddress(url), onClick = {
                val updated = entry.copy(title = title.trim(), url = url)
                shortcuts { list -> if (list.any { it.id == entry.id }) list.map { if (it.id == entry.id) updated else it } else list + updated }
                dismiss()
            }) { Text("Save shortcut") }
        },
        dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } }
    )
}
