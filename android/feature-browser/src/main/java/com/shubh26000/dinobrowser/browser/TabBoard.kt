package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.glass.GlassSearch
import com.shubh26000.dinobrowser.glass.GlassSegmented
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph

@Composable
internal fun TabStrip(tabs: WebTabs, select: (WebTab) -> Unit, newTab: (Rect?) -> Unit) {
    LazyRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(horizontal = DinoMetrics.compact)) {
        items(tabs.tabs, key = { it.id }) { tab ->
            FilterChip(tab == tabs.active, { select(tab) }, label = { Text(tab.title.take(32), maxLines = 1) })
        }
        item { TabAddButton("New tab", newTab) }
    }
}

@Composable
private fun TabAddButton(label: String, add: (Rect?) -> Unit) {
    var bounds by remember { mutableStateOf<Rect?>(null) }
    TextButton(onClick = { add(bounds) }, modifier = Modifier.onGloballyPositioned { bounds = it.boundsInWindow() }) {
        Text(label)
    }
}

@Composable
internal fun TabBoard(
    tabs: WebTabs,
    select: (WebTab, Rect?) -> Unit,
    close: (WebTab) -> Unit,
    modifier: Modifier,
    list: Boolean,
    privateMode: Boolean,
    switchMode: (() -> Unit)?,
    newTab: (Rect?) -> Unit,
    done: () -> Unit,
    bookmark: ((List<WebTab>) -> Unit)?,
    forget: ((List<WebTab>) -> Unit)?,
    history: () -> Unit,
    activeCard: (Rect) -> Unit,
    groupTab: String? = null,
    consumeGroupTab: () -> Unit = {}
) {
    var editing by remember { mutableStateOf<List<WebTab>?>(null) }
    var selectedIds by remember { mutableStateOf(emptySet<String>()) }
    var collapsedGroups by remember { mutableStateOf(emptySet<String>()) }
    var confirmClose by remember { mutableStateOf<List<WebTab>?>(null) }
    var searching by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var focusedGroup by remember { mutableStateOf<String?>(null) }
    val grid = rememberLazyGridState()
    val motion = LocalGlassQuality.current.motion
    val selected = tabs.tabs.filter { it.id in selectedIds }
    fun toggle(tab: WebTab) {
        selectedIds = if (tab.id in selectedIds) selectedIds - tab.id else selectedIds + tab.id
    }
    val groups = tabs.tabs.filter { it.title.contains(query, true) || it.url?.contains(query, true) == true }
        .sortedWith(compareByDescending<WebTab> { it.group != null && it.group == focusedGroup }.thenByDescending { it.pinned })
        .groupBy { it.group }
    LaunchedEffect(focusedGroup) {
        if (focusedGroup != null) grid.scrollToItem(0)
    }
    LaunchedEffect(groupTab) {
        if (groupTab != null) {
            editing = tabs.tabs.firstOrNull { it.id == groupTab }?.let(::listOf)
            consumeGroupTab()
        }
    }
    Column(modifier) {
        if (switchMode != null) {
            GlassSegmented(listOf("Regular", "Private"), if (privateMode) 1 else 0, {
                if ((it == 1) != privateMode) switchMode()
            }, Modifier.padding(horizontal = GlassTokens.margin, vertical = 4.dp))
        }
        if (searching) {
            OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin), label = { Text("Search tabs") }, singleLine = true)
        } else {
            GlassSearch("Search tabs", { searching = true }, Modifier.padding(horizontal = GlassTokens.margin, vertical = 4.dp))
        }
        LazyVerticalGrid(
            columns = if (list) GridCells.Fixed(1) else GridCells.Adaptive(170.dp),
            modifier = Modifier.weight(1f).fillMaxWidth(),
            state = grid,
            contentPadding = PaddingValues(DinoMetrics.gutter),
            verticalArrangement = Arrangement.spacedBy(DinoMetrics.compact),
            horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)
        ) {
            groups.forEach { (group, entries) ->
                if (group != null) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        TextButton(onClick = { collapsedGroups = if (group in collapsedGroups) collapsedGroups - group else collapsedGroups + group }) {
                            Text(group)
                            Text(if (group in collapsedGroups) "  +" else "  −")
                        }
                    }
                }
                if (group in collapsedGroups && query.isBlank()) return@forEach
                val ordered = entries.sortedByDescending { it.pinned }
                items(ordered, key = { it.id }) { tab ->
                    var bounds by remember(tab.id) { mutableStateOf<Rect?>(null) }
                    Card(
                        onClick = { if (selectedIds.isEmpty()) select(tab, bounds) else toggle(tab) },
                        shape = androidx.compose.foundation.shape.RoundedCornerShape(24.dp),
                        modifier = (if (motion) Modifier.animateItem() else Modifier)
                            .onGloballyPositioned {
                                bounds = it.boundsInWindow()
                                if (tab == tabs.active) bounds?.let(activeCard)
                            }.semantics { this.selected = tab.id in selectedIds }.pointerInput(tab.id) {
                                var point = Offset.Zero
                                var movement = Offset.Zero
                                detectDragGesturesAfterLongPress(
                                    onDragStart = { start ->
                                        movement = Offset.Zero
                                        val item = grid.layoutInfo.visibleItemsInfo.firstOrNull { it.key == tab.id }
                                        point = if (item != null) Offset(item.offset.x.toFloat(), item.offset.y.toFloat()) + start else start
                                    },
                                    onDragEnd = {
                                        if (movement.getDistance() < 12.dp.toPx()) {
                                            toggle(tab)
                                        } else {
                                            val target = grid.layoutInfo.visibleItemsInfo.firstOrNull {
                                                point.x >= it.offset.x &&
                                                    point.x < it.offset.x + it.size.width &&
                                                    point.y >= it.offset.y &&
                                                    point.y < it.offset.y + it.size.height
                                            }
                                            tabs.tabs.firstOrNull { it.id == target?.key }?.let { tabs.move(tab, it) }
                                        }
                                    }
                                ) { change, amount ->
                                    change.consume()
                                    point += amount
                                    movement += amount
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
                        Row(Modifier.fillMaxWidth().padding(start = DinoMetrics.compact), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                when {
                                    tab == tabs.active -> "Current tab"
                                    tab.pinned -> "Pinned"
                                    else -> tab.url?.let(::siteHost).orEmpty()
                                },
                                Modifier.weight(1f),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Box {
                                var menuOpen by remember { mutableStateOf(false) }
                                DinoIconButton(Glyph.Menu, "Options for " + tab.title) { menuOpen = true }
                                DropdownMenu(menuOpen, { menuOpen = false }) {
                                    DropdownMenuItem(text = { Text(if (tab.pinned) "Unpin" else "Pin") }, onClick = {
                                        menuOpen = false
                                        tab.pinned = !tab.pinned
                                    })
                                    DropdownMenuItem(text = { Text("Group") }, onClick = {
                                        menuOpen = false
                                        editing = listOf(tab)
                                    })
                                    DropdownMenuItem(text = { Text(if (tab.id in selectedIds) "Deselect" else "Select") }, onClick = {
                                        menuOpen = false
                                        toggle(tab)
                                    })
                                }
                            }
                        }
                    }
                }
            }
        }
        GlassSurface(Modifier.padding(horizontal = GlassTokens.margin, vertical = 6.dp), shape = GlassTokens.sheet) {
            Column(Modifier.fillMaxWidth().padding(4.dp)) {
                if (selected.isEmpty()) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                        TextButton(onClick = { confirmClose = tabs.tabs.toList() }) { Text("Close all") }
                        TabAddButton("+ New tab", newTab)
                        TextButton(onClick = done) { Text("Done") }
                    }
                    TextButton(onClick = history) { Text("Page history") }
                } else {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        TextButton(onClick = { confirmClose = selected }) { Text("Close (${selected.size})") }
                        TextButton(onClick = { editing = selected }) { Text("Move to group") }
                        TextButton(onClick = { selectedIds = emptySet() }) { Text("Done") }
                    }
                    if (bookmark != null || forget != null) {
                        Row {
                            bookmark?.let { action ->
                                TextButton(onClick = {
                                    action(selected)
                                    selectedIds = emptySet()
                                }) { Text("Bookmark all") }
                            }
                            forget?.let { action -> TextButton(onClick = { action(selected) }) { Text("Forget") } }
                        }
                    }
                }
            }
        }
    }
    confirmClose?.let { closing ->
        com.shubh26000.dinobrowser.glass.GlassDialog({ confirmClose = null }, "Close ${closing.size} tabs?") {
            TextButton(onClick = { confirmClose = null }) { Text("Cancel") }
            TextButton(onClick = {
                closing.forEach(close)
                selectedIds = emptySet()
                confirmClose = null
            }) { Text("Close tabs") }
        }
    }
    editing?.let { editingTabs ->
        var name by remember(editingTabs) { mutableStateOf(editingTabs.firstOrNull()?.group.orEmpty()) }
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
                    val group = name.trim().ifBlank { null }
                    editingTabs.forEach { it.group = group }
                    if (group != null) collapsedGroups = collapsedGroups - group
                    focusedGroup = group
                    editing = null
                }) { Text("Save group") }
            },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("Cancel") } }
        )
    }
}
