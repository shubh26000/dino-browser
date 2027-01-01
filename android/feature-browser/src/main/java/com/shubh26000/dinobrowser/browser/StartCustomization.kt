package com.shubh26000.dinobrowser.browser

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MAX_SHORTCUTS
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.Shortcut
import com.shubh26000.dinobrowser.data.defaultShortcuts
import com.shubh26000.dinobrowser.data.isWebAddress
import com.shubh26000.dinobrowser.glass.GlassBackdrop
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.revealDinoContent
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// IDs and credits travel together so a shuffled tab always credits its own photo.
internal val landscapeCredits: Map<Int, String?> = linkedMapOf(
    R.drawable.wallpaper_alpine_lake to "Gregg M. Erickson",
    R.drawable.wallpaper_waterfall to "Basile Morin",
    R.drawable.wallpaper_desert_dusk to "Z3lvs",
    R.drawable.wallpaper_milky_way to "Anna Cirimele / NPS",
    R.drawable.wallpaper_pacific_coast to "David Iliff",
    R.drawable.wallpaper_aurora to null,
    R.drawable.wallpaper_canyon to null,
    R.drawable.wallpaper_redwood_mist to null,
    R.drawable.wallpaper_10 to "Paul Jarvis",
    R.drawable.wallpaper_11 to "Paul Jarvis",
    R.drawable.wallpaper_12 to "Paul Jarvis",
    R.drawable.wallpaper_15 to "Paul Jarvis",
    R.drawable.wallpaper_28 to "Jerry Adney",
    R.drawable.wallpaper_29 to "Go Wild",
    R.drawable.wallpaper_49 to "Margaret Barley",
    R.drawable.wallpaper_54 to "Nicholas Swanson",
    R.drawable.wallpaper_57 to "Nicholas Swanson",
    R.drawable.wallpaper_62 to "Daniel Genser",
    R.drawable.wallpaper_82 to "Rula Sibai",
    R.drawable.wallpaper_83 to "Julie Geiger",
    R.drawable.wallpaper_110 to "Kenneth Thewissen",
    R.drawable.wallpaper_128 to "Matteo Minelli",
    R.drawable.wallpaper_167 to "petradr",
    R.drawable.wallpaper_174 to "Linh Nguyen",
    R.drawable.wallpaper_184 to "Tim de Groot",
    R.drawable.wallpaper_218 to "Monika Majkowska",
    R.drawable.wallpaper_231 to "Aleksandra Boguslawska",
    R.drawable.wallpaper_251 to "Tiago Gerken",
    R.drawable.wallpaper_287 to "Aleksandra Boguslawska",
    R.drawable.wallpaper_314 to "Fré Sonneveld",
    R.drawable.wallpaper_321 to "Björn Simon",
    R.drawable.wallpaper_327 to "Ryan Schroeder",
    R.drawable.wallpaper_335 to "Danka & Peter",
    R.drawable.wallpaper_344 to "Alex Gindin",
    R.drawable.wallpaper_1002 to "NASA",
    R.drawable.wallpaper_1015 to "Alexey Topolyanskiy",
    R.drawable.wallpaper_1016 to "Philippe Wuyts",
    R.drawable.wallpaper_1018 to "Andrew Ridley",
    R.drawable.wallpaper_1022 to "Vashishtha Jogi",
    R.drawable.wallpaper_1043 to "Christian Joudrey"
)

private data class WallpaperSize(val resource: Int, val sample: Int)

private val wallpapers = object : LruCache<WallpaperSize, ImageBitmap>(16 * 1024 * 1024) {
    override fun sizeOf(key: WallpaperSize, value: ImageBitmap): Int = value.width * value.height * 4
}

private suspend fun loadPhoto(context: android.content.Context, size: WallpaperSize) = withContext(Dispatchers.IO) {
    wallpapers.get(size) ?: readWallpaper(
        context,
        size.resource,
        BitmapFactory.Options().apply {
            inScaled = false
            inSampleSize = size.sample
        }
    )?.also { it.prepareToDraw() }?.asImageBitmap()?.also { wallpapers.put(size, it) }
}

internal suspend fun prepareTabPhoto(context: android.content.Context, resource: Int) {
    val size = WallpaperSize(resource, 4)
    if (wallpapers.get(size) == null) loadPhoto(context, size)
}

@Composable
internal fun rememberWallpaperBitmap(resource: Int?, sample: Int): ImageBitmap? {
    val context = LocalContext.current
    val size = resource?.let { WallpaperSize(it, sample) } ?: return null
    return key(size) {
        val cached = remember { wallpapers.get(size) }
        if (cached != null) {
            cached
        } else {
            val bitmap by produceState<ImageBitmap?>(null, context) { value = loadPhoto(context, size) }
            bitmap
        }
    }
}

@Composable
internal fun WallpaperThumbnail(resource: Int, modifier: Modifier = Modifier) {
    val bitmap = key(resource) { rememberWallpaperBitmap(resource, 4) }
    val colors = MaterialTheme.colorScheme
    Box(modifier.background(Brush.linearGradient(listOf(colors.primaryContainer, colors.surface, colors.tertiaryContainer)))) {
        bitmap?.let { Image(it, null, Modifier.matchParentSize(), contentScale = ContentScale.Crop) }
    }
}

@Composable
internal fun StartCustomization(
    data: BrowserData,
    preferences: ((Preferences) -> Preferences) -> Unit,
    shortcuts: ((List<Shortcut>) -> List<Shortcut>) -> Unit,
    restoreDefaults: () -> Unit,
    close: () -> Unit,
    backdrop: GlassBackdrop? = null
) {
    var editing by remember { mutableStateOf<Shortcut?>(null) }
    var detent by rememberSaveable { mutableStateOf(Detent.Half) }
    val saved = data.shortcuts ?: defaultShortcuts
    val prefs = data.preferences
    OverlaySurface("Customize start page", prefs, detent, { detent = it }, close, anchored = false, backdrop = backdrop) {
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth().revealDinoContent(Unit, distance = 8.dp, initialAlpha = .72f),
            contentPadding = PaddingValues(horizontal = DinoMetrics.gutter, vertical = 8.dp)
        ) {
            item {
                CustomizeToggle("Show shortcuts", prefs.showShortcuts) { value -> preferences { it.copy(showShortcuts = value) } }
                CustomizeToggle("Show privacy activity", prefs.startWidgets) { value -> preferences { it.copy(startWidgets = value) } }
                CustomizeToggle("Show clock", prefs.showClock) { value -> preferences { it.copy(showClock = value) } }
                CustomizeToggle("Show search box", prefs.showSearchBox) { value -> preferences { it.copy(showSearchBox = value) } }
                HorizontalDivider(Modifier.padding(vertical = 8.dp))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Shortcuts", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                    TextButton(onClick = restoreDefaults) { Text("Restore defaults") }
                }
                Button(enabled = saved.size < MAX_SHORTCUTS, onClick = { editing = Shortcut(UUID.randomUUID().toString(), "", "") }) {
                    Text("Add shortcut")
                }
            }
            items(saved, key = Shortcut::id) { shortcut ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = { editing = shortcut }, modifier = Modifier.weight(1f)) {
                        Text(shortcut.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    DinoIconButton(Glyph.Close, "Remove " + shortcut.title) { shortcuts { entries -> entries.filterNot { it.id == shortcut.id } } }
                }
            }
        }
    }
    editing?.let { entry -> ShortcutEditor(entry, shortcuts) { editing = null } }
}

@Composable
private fun CustomizeToggle(label: String, checked: Boolean, change: (Boolean) -> Unit) {
    ListItem(trailingContent = { Switch(checked, change) }) { Text(label) }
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
