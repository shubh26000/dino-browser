package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph

@Composable
internal fun TabStrip(tabs: WebTabs, select: (WebTab) -> Unit, newTab: () -> Unit) {
    LazyRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(horizontal = DinoMetrics.compact)) {
        items(tabs.tabs, key = { it.id }) { tab ->
            FilterChip(tab == tabs.active, { select(tab) }, label = { Text(tab.title.take(32), maxLines = 1) })
        }
        item { TextButton(onClick = newTab) { Text("New tab") } }
    }
}

@Composable
internal fun TabBoard(tabs: WebTabs, select: (WebTab) -> Unit, close: (WebTab) -> Unit, modifier: Modifier, list: Boolean) {
    var editing by remember { mutableStateOf<WebTab?>(null) }
    val grid = rememberLazyGridState()
    val groups = tabs.tabs.groupBy { it.group }
    LazyVerticalGrid(
        columns = if (list) GridCells.Fixed(1) else GridCells.Adaptive(170.dp),
        modifier = modifier,
        state = grid,
        contentPadding = PaddingValues(DinoMetrics.gutter),
        verticalArrangement = Arrangement.spacedBy(DinoMetrics.compact),
        horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)
    ) {
        groups.forEach { (group, entries) ->
            if (group != null || groups.size > 1) item(span = { GridItemSpan(maxLineSpan) }) { SettingsHeading(group ?: "Ungrouped") }
            val ordered = entries.sortedByDescending { it.pinned }
            items(ordered, key = { it.id }) { tab ->
                Card(
                    onClick = { select(tab) },
                    modifier = Modifier.pointerInput(tab.id) {
                        var point = Offset.Zero
                        detectDragGesturesAfterLongPress(
                            onDragStart = { start ->
                                val item = grid.layoutInfo.visibleItemsInfo.firstOrNull { it.key == tab.id }
                                point = if (item != null) Offset(item.offset.x.toFloat(), item.offset.y.toFloat()) + start else start
                            },
                            onDragEnd = {
                                val target = grid.layoutInfo.visibleItemsInfo.firstOrNull {
                                    point.x >= it.offset.x &&
                                        point.x < it.offset.x + it.size.width &&
                                        point.y >= it.offset.y &&
                                        point.y < it.offset.y + it.size.height
                                }
                                tabs.tabs.firstOrNull { it.id == target?.key }?.let { tabs.move(tab, it) }
                            }
                        ) { change, amount ->
                            change.consume()
                            point += amount
                        }
                    }
                ) {
                    Row(Modifier.fillMaxWidth().padding(start = DinoMetrics.compact), verticalAlignment = Alignment.CenterVertically) {
                        tab.favicon?.let { Image(it.asImageBitmap(), null, Modifier.size(18.dp)) }
                        Text(tab.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        DinoIconButton(Glyph.Close, "Close " + tab.title) { close(tab) }
                    }
                    if (!list) {
                        tab.thumbnail?.let {
                            Image(it.asImageBitmap(), null, Modifier.fillMaxWidth().height(72.dp), contentScale = ContentScale.Crop)
                        }
                    }
                    Row {
                        TextButton(onClick = { tab.pinned = !tab.pinned }) { Text(if (tab.pinned) "Unpin" else "Pin") }
                        TextButton(onClick = { editing = tab }) { Text("Group") }
                    }
                    if (tab == tabs.active) Text("Current tab", modifier = Modifier.padding(DinoMetrics.compact))
                }
            }
        }
    }
    editing?.let { tab ->
        var name by remember(tab) { mutableStateOf(tab.group.orEmpty()) }
        AlertDialog(
            onDismissRequest = { editing = null },
            title = { Text("Move tab to group") },
            text = {
                OutlinedTextField(name, { name = it.take(40) }, label = { Text("Group name") }, supportingText = {
                    val currentGroups = groups.keys.filterNotNull()
                    Text(if (currentGroups.isEmpty()) "Enter a name to create a group. Leave blank to ungroup." else currentGroups.joinToString(limit = 5))
                }, singleLine = true)
            },
            confirmButton = {
                Button(onClick = {
                    tab.group = name.trim().ifBlank { null }
                    editing = null
                }) { Text("Save group") }
            },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("Cancel") } }
        )
    }
}
