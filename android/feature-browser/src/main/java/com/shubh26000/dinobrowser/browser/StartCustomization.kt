package com.shubh26000.dinobrowser.browser

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MAX_SHORTCUTS
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.Shortcut
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.data.defaultShortcuts
import com.shubh26000.dinobrowser.data.isWebAddress
import com.shubh26000.dinobrowser.data.withShuffle
import com.shubh26000.dinobrowser.glass.GlassBackdrop
import com.shubh26000.dinobrowser.glass.GlassSegmented
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.revealDinoContent
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@DrawableRes
internal fun wallpaperImage(wallpaper: StartWallpaper): Int? = when (wallpaper) {
    StartWallpaper.Custom -> 0
    StartWallpaper.Theme -> null
    StartWallpaper.AlpineLake -> R.drawable.wallpaper_alpine_lake
    StartWallpaper.Waterfall -> R.drawable.wallpaper_waterfall
    StartWallpaper.DesertDusk -> R.drawable.wallpaper_desert_dusk
    StartWallpaper.MilkyWay -> R.drawable.wallpaper_milky_way
    StartWallpaper.PacificCoast -> R.drawable.wallpaper_pacific_coast
    StartWallpaper.Aurora -> R.drawable.wallpaper_aurora
    StartWallpaper.Canyon -> R.drawable.wallpaper_canyon
    StartWallpaper.RedwoodMist -> R.drawable.wallpaper_redwood_mist
}

internal val wallpaperLabels = listOf(
    "Dino theme", "Alpine Lake", "Forest Falls", "Desert Dusk", "Milky Way", "Pacific Coast", "Aurora Lake", "Sandstone Light", "Redwood Mist", "My photo"
)

private val wallpaperGallery = listOf(StartWallpaper.RedwoodMist) + StartWallpaper.entries.filterNot { it == StartWallpaper.RedwoodMist }

internal fun wallpaperCredit(wallpaper: StartWallpaper): String? = when (wallpaper) {
    StartWallpaper.Custom -> "Your photo"
    StartWallpaper.Theme, StartWallpaper.Aurora, StartWallpaper.Canyon, StartWallpaper.RedwoodMist -> null
    StartWallpaper.AlpineLake -> "Gregg M. Erickson"
    StartWallpaper.Waterfall -> "Basile Morin"
    StartWallpaper.DesertDusk -> "Z3lvs"
    StartWallpaper.MilkyWay -> "Anna Cirimele / NPS"
    StartWallpaper.PacificCoast -> "David Iliff"
}

private data class WallpaperSize(val resource: Int, val sample: Int, val revision: String)

private val wallpapers = object : LruCache<WallpaperSize, ImageBitmap>(16 * 1024 * 1024) {
    override fun sizeOf(key: WallpaperSize, value: ImageBitmap): Int = value.width * value.height * 4
}

@Composable
internal fun rememberWallpaperBitmap(resource: Int?, sample: Int): ImageBitmap? {
    val context = LocalContext.current
    val resources = context.resources
    val revision = if (resource == 0) LocalPhotoRevision.current else ""
    val size = resource?.let { WallpaperSize(it, sample, revision) }
    val initial = remember(size) { size?.let(wallpapers::get) }
    val bitmap by produceState(initial, size, resources) {
        if (size == null) {
            value = null
        } else {
            value = withContext(Dispatchers.IO) {
                wallpapers.get(size) ?: readWallpaper(
                    context,
                    size.resource,
                    BitmapFactory.Options().apply {
                        inScaled = false
                        inSampleSize = size.sample
                    }
                )?.asImageBitmap()?.also { wallpapers.put(size, it) }
            }
        }
    }
    return if (size == null) null else bitmap
}

@Composable
internal fun WallpaperThumbnail(wallpaper: StartWallpaper, modifier: Modifier = Modifier) {
    val resource = wallpaperImage(wallpaper)
    val bitmap = key(resource) { rememberWallpaperBitmap(resource, 2) }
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
    var section by rememberSaveable { mutableIntStateOf(0) }
    var detent by rememberSaveable { mutableStateOf(Detent.Half) }
    val saved = data.shortcuts ?: defaultShortcuts
    val prefs = data.preferences
    OverlaySurface("Customize start page", prefs, detent, { detent = it }, close, anchored = false, backdrop = backdrop) {
        GlassSegmented(listOf("Wallpapers", "Start page"), section, { section = it }, Modifier.padding(horizontal = DinoMetrics.gutter))
        if (section == 0) {
            PhotoPicker(prefs, preferences)
            Box(Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter)) {
                CustomizeToggle("Shuffle photos on new tabs", prefs.shufflePhotos) { enabled ->
                    preferences { it.withShuffle(enabled) }
                }
            }
            LazyVerticalGrid(
                columns = GridCells.Adaptive(136.dp),
                modifier = Modifier.weight(1f).fillMaxWidth().revealDinoContent(section, distance = 8.dp, initialAlpha = .72f),
                contentPadding = PaddingValues(DinoMetrics.gutter),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(if (prefs.photoRevision.isBlank()) wallpaperGallery - StartWallpaper.Custom else listOf(StartWallpaper.Custom) + (wallpaperGallery - StartWallpaper.Custom), key = StartWallpaper::name) { wallpaper ->
                    WallpaperTile(wallpaper, !prefs.shufflePhotos && prefs.wallpaper == wallpaper) { preferences { it.copy(wallpaper = wallpaper, shufflePhotos = false) } }
                }
            }
            val credit = wallpaperCredit(prefs.wallpaper) ?: "Dino artwork".takeUnless { prefs.wallpaper == StartWallpaper.Theme }
            credit?.let {
                Text(
                    it,
                    Modifier.padding(horizontal = DinoMetrics.gutter, vertical = 8.dp),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else {
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth().revealDinoContent(section, distance = 8.dp, initialAlpha = .72f),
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
    }
    editing?.let { entry -> ShortcutEditor(entry, shortcuts) { editing = null } }
}

@Composable
private fun WallpaperTile(wallpaper: StartWallpaper, selected: Boolean, choose: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    val colors = MaterialTheme.colorScheme
    Box(
        Modifier.fillMaxWidth().aspectRatio(1.14f).clip(shape)
            .border(if (selected) 2.dp else 0.5.dp, if (selected) colors.primary else colors.outlineVariant, shape)
            .selectable(selected, role = Role.RadioButton, onClick = choose)
    ) {
        WallpaperThumbnail(wallpaper, Modifier.matchParentSize())
        Box(
            Modifier.matchParentSize().background(
                Brush.verticalGradient(
                    0f to Color.Transparent,
                    .45f to Color.Transparent,
                    1f to Color(0xe8081016)
                )
            )
        )
        Text(
            wallpaperLabels[wallpaper.ordinal],
            Modifier.align(Alignment.BottomStart).padding(horizontal = 10.dp, vertical = 8.dp),
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = MaterialTheme.typography.labelLarge
        )
        if (selected) {
            Text(
                "✓",
                Modifier.align(Alignment.TopEnd).padding(8.dp).background(colors.primary, RoundedCornerShape(50)).padding(horizontal = 6.dp, vertical = 2.dp),
                color = colors.onPrimary,
                style = MaterialTheme.typography.labelMedium
            )
        }
    }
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
