package com.shubh26000.dinobrowser.browser

import android.graphics.Bitmap
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.Bookmark
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph

@Composable
internal fun BookmarksScreen(
    bookmarks: List<Bookmark>,
    tabs: List<WebTab>,
    open: (String) -> Unit,
    openNew: (String) -> Unit,
    delete: (Bookmark) -> Unit,
    done: () -> Unit,
    highContrast: Boolean,
    modifier: Modifier
) {
    val search = rememberTextFieldState()
    val query = search.text.toString().trim()
    var alphabetical by rememberSaveable { mutableStateOf(false) }
    val scroll = rememberLazyListState()
    val sections = remember(bookmarks, query, alphabetical) {
        val matches = bookmarks.filter {
            it.title.contains(query, true) || it.url.contains(query, true) || it.folder.contains(query, true)
        }
        val sorted = if (alphabetical) matches.sortedBy { it.title.ifBlank { it.url }.lowercase() } else matches.asReversed()
        sorted.groupBy { it.folder }
    }
    // The sheet can enter composition during layout. Defer scrolling to the next measure.
    LaunchedEffect(query, alphabetical) { scroll.requestScrollToItem(0) }
    BrowserGlassScene(modifier, highContrast) {
        val quality = LocalGlassQuality.current
        val colors = MaterialTheme.colorScheme
        Column(Modifier.fillMaxSize()) {
            CollectionHeader("Bookmarks", bookmarks.size, done) {
                if (bookmarks.size > 1) {
                    TextButton(
                        onClick = { alphabetical = !alphabetical },
                        modifier = Modifier.semantics { contentDescription = if (alphabetical) "Sort by newest" else "Sort by title" },
                        colors = ButtonDefaults.textButtonColors(containerColor = colors.primary.copy(alpha = .1f)),
                        contentPadding = PaddingValues(horizontal = 12.dp)
                    ) {
                        Canvas(Modifier.padding(end = 7.dp).size(16.dp)) {
                            repeat(3) { line ->
                                val y = size.height * (.2f + line * .3f)
                                drawLine(colors.primary, Offset(0f, y), Offset(size.width * (1f - line * .3f), y), 1.6.dp.toPx(), StrokeCap.Round)
                            }
                        }
                        Text(if (alphabetical) "A–Z" else "Newest")
                    }
                }
            }
            CollectionSearch(search, "Search bookmarks", "Clear bookmark search", Modifier.padding(horizontal = DinoMetrics.gutter))
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                state = scroll,
                contentPadding = PaddingValues(DinoMetrics.gutter),
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                if (sections.isEmpty()) {
                    item {
                        if (bookmarks.isEmpty()) {
                            CollectionEmpty("No bookmarks yet", "Tap the bookmark icon on a page to save it here.", Glyph.Bookmark)
                        } else {
                            CollectionEmpty("No bookmarks found", "Try a different title, address or folder.", Glyph.Search)
                        }
                    }
                }
                sections.forEach { (folder, entries) ->
                    if (folder.isNotBlank() || sections.size > 1) {
                        item {
                            Text(
                                folder.ifBlank { "Unfiled" },
                                Modifier.padding(start = 6.dp, top = 12.dp, bottom = 8.dp),
                                color = colors.primary,
                                style = MaterialTheme.typography.titleSmall
                            )
                        }
                    }
                    itemsIndexed(entries, key = { _, entry -> entry.id }) { index, entry ->
                        val top = if (index == 0) 22.dp else 5.dp
                        val bottom = if (index == entries.lastIndex) 22.dp else 5.dp
                        val shape = RoundedCornerShape(top, top, bottom, bottom)
                        val row = if (quality.motion) Modifier.animateItem() else Modifier
                        val favicon = tabs.firstOrNull { !it.atHome && it.url == entry.url }?.favicon
                        BookmarkRow(
                            entry,
                            favicon,
                            { open(entry.url) },
                            { openNew(entry.url) },
                            { delete(entry) },
                            row.clip(shape).background(colors.surface.copy(alpha = if (quality.tier == GlassTier.Solid) 1f else .78f))
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BookmarkRow(entry: Bookmark, favicon: Bitmap?, open: () -> Unit, openNew: () -> Unit, remove: () -> Unit, modifier: Modifier) {
    val colors = MaterialTheme.colorScheme
    val host = remember(entry.url) { siteHost(entry.url)?.removePrefix("www.").orEmpty() }
    val title = entry.title.ifBlank { host.ifBlank { entry.url } }
    val subtitle = if (title == host || entry.title == entry.url) entry.url else host
    var actions by remember { mutableStateOf(false) }
    Row(
        modifier.fillMaxWidth().clickable(onClick = open).heightIn(min = 78.dp).padding(start = 14.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        val hue = (host.hashCode() and Int.MAX_VALUE) % 360
        val tint = lerp(colors.surface, Color.hsl(hue.toFloat(), .68f, .55f), .22f)
        Box(Modifier.size(44.dp).background(tint, RoundedCornerShape(15.dp)), contentAlignment = Alignment.Center) {
            if (favicon != null) {
                Image(remember(favicon) { favicon.asImageBitmap() }, null, Modifier.size(25.dp))
            } else {
                Text(host.ifBlank { title }.take(1).uppercase(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            }
        }
        Column(Modifier.weight(1f).padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotBlank() && subtitle != title) {
                Text(subtitle, color = colors.onSurfaceVariant, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Box {
            CollectionOptions("Options for $title", colors.onSurfaceVariant) { actions = true }
            DropdownMenu(actions, { actions = false }) {
                DropdownMenuItem(
                    text = { Text("Open in new tab") },
                    leadingIcon = { DinoGlyph(Glyph.Add, colors.primary) },
                    onClick = {
                        actions = false
                        openNew()
                    }
                )
                DropdownMenuItem(
                    text = { Text("Remove bookmark") },
                    leadingIcon = { DinoGlyph(Glyph.Close, colors.error) },
                    onClick = {
                        actions = false
                        remove()
                    }
                )
            }
        }
    }
}
