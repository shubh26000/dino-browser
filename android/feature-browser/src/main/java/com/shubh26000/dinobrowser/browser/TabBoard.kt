package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.glass.GlassSegmented
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import com.shubh26000.dinobrowser.ui.LocalDinoPalette

@Composable
private fun WebTab.displayTitle() = if (atHome) stringResource(R.string.panel_start) else title

@Composable
internal fun TabStrip(tabs: WebTabs, select: (WebTab) -> Unit, newTab: (Rect?) -> Unit) {
    LazyRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(horizontal = DinoMetrics.compact)) {
        items(tabs.tabs, key = { it.id }) { tab ->
            FilterChip(tab == tabs.active, { select(tab) }, label = { Text(tab.displayTitle().take(32), maxLines = 1) })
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
    emptyBoard: Boolean,
    list: Boolean,
    highContrast: Boolean,
    changeView: () -> Unit,
    wallpaper: (WebTab) -> StartWallpaper,
    confirmCloseMany: Boolean,
    privateMode: Boolean,
    matchSiteColors: Boolean,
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
    val searchField = rememberTextFieldState()
    val query = searchField.text.toString()
    var focusedGroup by remember { mutableStateOf<String?>(null) }
    val grid = rememberLazyGridState()
    val motion = LocalGlassQuality.current.motion
    val motionMode = LocalDinoMotion.current
    val colors = MaterialTheme.colorScheme
    val palette = LocalDinoPalette.current
    val wide = LocalConfiguration.current.screenWidthDp >= 620
    var actionsOpen by remember { mutableStateOf(false) }
    var showClosed by remember { mutableStateOf(false) }
    if (showClosed) {
        ClosedTabsDialog(tabs.recentlyClosed, tabs.tabs.size < 40, { showClosed = false }) { id ->
            val spare = tabs.active.takeIf { emptyBoard }
            if (tabs.restoreClosed(id)) {
                if (spare != null) tabs.close(spare)
                showClosed = false
                select(tabs.active, null)
            }
        }
    }
    var addBounds by remember { mutableStateOf<Rect?>(null) }
    val selected = tabs.tabs.filter { it.id in selectedIds }
    fun closeTabs(entries: List<WebTab>) {
        // Closing the active tab selects and loads its neighbor. Close it last in a batch.
        val ordered = entries.sortedBy { it == tabs.active }
        if (confirmCloseMany && entries.size > 1) {
            confirmClose = ordered
        } else {
            ordered.forEach(close)
            selectedIds = emptySet()
        }
    }
    fun toggle(tab: WebTab) {
        selectedIds = if (tab.id in selectedIds) selectedIds - tab.id else selectedIds + tab.id
    }
    val duplicates = tabs.tabs.asSequence().filterNot { it.atHome }.mapNotNull { it.url }
        .groupingBy { it }.eachCount().filterValues { it > 1 }
    var duplicatesOnly by remember(duplicates.isEmpty()) { mutableStateOf(false) }
    val homeTitle = stringResource(R.string.panel_start)
    val groups = tabs.tabs.filter { tab ->
        when {
            emptyBoard -> false
            tab.atHome -> !duplicatesOnly && homeTitle.contains(query, true)
            duplicatesOnly && tab.url !in duplicates -> false
            else -> tab.title.contains(query, true) || tab.url?.contains(query, true) == true
        }
    }
        .sortedWith(compareByDescending<WebTab> { it.group != null && it.group == focusedGroup }.thenByDescending { it.pinned })
        .groupBy { it.group }
    LaunchedEffect(focusedGroup) {
        if (focusedGroup != null) grid.requestScrollToItem(0)
    }
    LaunchedEffect(groupTab) {
        if (groupTab != null) {
            editing = tabs.tabs.firstOrNull { it.id == groupTab }?.let(::listOf)
            consumeGroupTab()
        }
    }
    BrowserGlassScene(modifier, highContrast) {
        Column(Modifier.fillMaxSize()) {
            CollectionHeader(if (privateMode) "Private tabs" else "Tabs", if (emptyBoard) 0 else tabs.tabs.size, done) {
                TabLayoutButton(list, changeView)
            }
            if (switchMode != null) {
                GlassSegmented(listOf("Regular", "Private"), if (privateMode) 1 else 0, {
                    if ((it == 1) != privateMode) switchMode()
                }, Modifier.padding(horizontal = DinoMetrics.gutter).padding(bottom = 10.dp))
            }
            CollectionSearch(searchField, "Search tabs", "Clear tab search", Modifier.padding(horizontal = DinoMetrics.gutter))
            if (duplicates.isNotEmpty()) {
                TextButton(onClick = { duplicatesOnly = !duplicatesOnly }, modifier = Modifier.padding(horizontal = DinoMetrics.gutter)) {
                    Text(if (duplicatesOnly) "Show all tabs" else "Show duplicate tabs (${duplicates.values.sum()})")
                }
            }
            if (groups.isEmpty()) {
                BoxWithConstraints(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    val title = if (emptyBoard) "You’ll find your tabs here" else "No matching tabs"
                    // Keep the result above the IME even when there's no room for artwork.
                    if (maxHeight < 248.dp) {
                        Text(title, style = MaterialTheme.typography.titleMedium)
                    } else if (emptyBoard) {
                        CollectionEmpty(title, "Tap + to open a new tab.", Glyph.Tabs)
                    } else {
                        CollectionEmpty(title, "Try another title or address.", Glyph.Search)
                    }
                }
            }
            LazyVerticalGrid(
                columns = when {
                    list -> GridCells.Fixed(1)
                    wide -> GridCells.Adaptive(188.dp)
                    else -> GridCells.Fixed(2)
                },
                modifier = if (groups.isEmpty()) Modifier.size(0.dp) else Modifier.weight(1f).fillMaxWidth(),
                state = grid,
                contentPadding = PaddingValues(DinoMetrics.gutter),
                verticalArrangement = Arrangement.spacedBy(if (list) 7.dp else 12.dp),
                horizontalArrangement = Arrangement.spacedBy(if (list) 7.dp else 12.dp)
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
                        val active = tab == tabs.active
                        val marked = tab.id in selectedIds
                        val shape = RoundedCornerShape(if (list) 19.dp else 23.dp)
                        val siteTone = tab.siteColor
                            ?.takeIf { matchSiteColors && active && !marked && !tab.atHome && tab.error == null && !tab.policy.blockScripts }
                        val fill by animateColorAsState(
                            when {
                                siteTone != null -> browserChromeTint(palette, Color(siteTone))
                                marked -> lerp(colors.surface, colors.primary, .28f)
                                active -> lerp(colors.surface, colors.primary, .16f)
                                else -> colors.surface
                            },
                            tween(DinoMotion.duration(motionMode, 170), easing = DinoMotion.standard),
                            label = "tab selection"
                        )
                        val contentColor = colors.onSurface
                        Card(
                            onClick = { if (selectedIds.isEmpty()) select(tab, bounds) else toggle(tab) },
                            shape = shape,
                            colors = CardDefaults.cardColors(containerColor = fill, contentColor = contentColor),
                            modifier = (
                                if (motion) {
                                    Modifier.animateItem(
                                        fadeInSpec = tween(160, easing = DinoMotion.enter),
                                        placementSpec = spring(dampingRatio = .88f, stiffness = 490f),
                                        fadeOutSpec = tween(120, easing = DinoMotion.exit)
                                    )
                                } else {
                                    Modifier
                                }
                                )
                                .testTag("tab-card")
                                .swipeTabToClose(selectedIds.isEmpty(), motion) { close(tab) }
                                .border(if (active || marked) 2.dp else 1.dp, if (active || marked) colors.primary else colors.outline.copy(alpha = .28f), shape)
                                .onGloballyPositioned {
                                    if (list) {
                                        bounds = it.boundsInWindow()
                                        if (active) bounds?.let(activeCard)
                                    }
                                }.semantics { this.selected = if (selectedIds.isEmpty()) active else marked }.pointerInput(tab.id) {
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
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = if (list) 72.dp else 50.dp).padding(start = 12.dp, end = 2.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                val icon = remember(tab.favicon) { tab.favicon?.asImageBitmap() }
                                val iconSize = if (list) 40.dp else 24.dp
                                Box(
                                    Modifier.size(iconSize).background(
                                        when {
                                            marked -> colors.primary
                                            list -> colors.surfaceVariant
                                            else -> Color.Transparent
                                        },
                                        RoundedCornerShape(if (list) 13.dp else 8.dp)
                                    ),
                                    contentAlignment = Alignment.Center
                                ) {
                                    when {
                                        marked -> SelectionCheck(colors.onPrimary)
                                        !tab.atHome && icon != null -> Image(icon, null, Modifier.size(if (list) 23.dp else 18.dp))
                                        else -> DinoGlyph(if (tab.atHome) Glyph.Home else Glyph.Globe, if (active) colors.primary else colors.onSurfaceVariant)
                                    }
                                }
                                Column(Modifier.weight(1f).padding(start = if (list) 12.dp else 7.dp, top = 6.dp, bottom = 6.dp)) {
                                    Text(
                                        tab.displayTitle(),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        style = if (list) MaterialTheme.typography.titleMedium else MaterialTheme.typography.titleSmall
                                    )
                                    if (list) {
                                        val detail = listOfNotNull(
                                            "Pinned".takeIf { tab.pinned },
                                            "Current tab".takeIf { active },
                                            siteHost(tab.url)?.removePrefix("www.")?.takeUnless { tab.atHome }
                                        ).joinToString(" · ")
                                        if (detail.isNotBlank()) {
                                            Text(detail, color = if (active) colors.primary else colors.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
                                        }
                                    }
                                }
                                if (list) TabCardOptions(tab, marked, { editing = listOf(tab) }, { toggle(tab) })
                                DinoIconButton(Glyph.Close, "Close " + tab.displayTitle()) { close(tab) }
                            }
                            if (!list) {
                                Box(
                                    Modifier.fillMaxWidth().padding(start = 5.dp, end = 5.dp, bottom = 5.dp).aspectRatio(.88f)
                                        .clip(RoundedCornerShape(17.dp)).background(colors.surfaceVariant)
                                        .onGloballyPositioned {
                                            bounds = it.boundsInWindow()
                                            if (active) bounds?.let(activeCard)
                                        },
                                    contentAlignment = Alignment.Center
                                ) {
                                    val preview = remember(tab.thumbnail) { tab.thumbnail?.asImageBitmap() }
                                    when {
                                        privateMode -> PreviewMark(Glyph.Shield)
                                        tab.atHome -> WallpaperThumbnail(wallpaper(tab), Modifier.matchParentSize())
                                        preview != null -> Image(preview, null, Modifier.matchParentSize(), contentScale = ContentScale.Crop, alignment = Alignment.TopCenter)
                                        else -> PreviewMark(Glyph.Globe)
                                    }
                                    if (tab.pinned) {
                                        Text(
                                            "Pinned",
                                            Modifier.align(Alignment.TopStart).padding(8.dp).background(colors.surface, GlassTokens.capsule).padding(horizontal = 10.dp, vertical = 4.dp),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = colors.primary
                                        )
                                    }
                                    Box(Modifier.align(Alignment.BottomEnd)) {
                                        TabCardOptions(tab, marked, { editing = listOf(tab) }, { toggle(tab) }, overPreview = true)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (selected.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter, vertical = 10.dp)) {
                    Button(
                        onClick = { newTab(addBounds) },
                        modifier = Modifier.align(Alignment.Center).size(52.dp)
                            .semantics { contentDescription = "New tab" }.onGloballyPositioned { addBounds = it.boundsInWindow() },
                        shape = RoundedCornerShape(17.dp),
                        contentPadding = PaddingValues(0.dp)
                    ) {
                        DinoGlyph(Glyph.Add, colors.onPrimary)
                    }
                    if (!emptyBoard || tabs.canReopen) {
                        Box(Modifier.align(Alignment.CenterEnd)) {
                            CollectionOptions("Tab actions") { actionsOpen = true }
                            DropdownMenu(actionsOpen, { actionsOpen = false }) {
                                if (tabs.canReopen) {
                                    DropdownMenuItem(text = { Text("Recently closed") }, onClick = {
                                        actionsOpen = false
                                        showClosed = true
                                    })
                                }
                                DropdownMenuItem(text = { Text("Close all") }, enabled = !emptyBoard, onClick = {
                                    actionsOpen = false
                                    closeTabs(tabs.tabs.toList())
                                })
                                DropdownMenuItem(text = { Text("Page history") }, onClick = {
                                    actionsOpen = false
                                    history()
                                })
                            }
                        }
                    }
                }
            } else {
                GlassSurface(Modifier.padding(horizontal = GlassTokens.margin, vertical = 6.dp), shape = GlassTokens.sheet) {
                    Column(Modifier.fillMaxWidth().padding(4.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            TextButton(onClick = { closeTabs(selected) }) { Text("Close (${selected.size})") }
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

@Composable
private fun TabCardOptions(tab: WebTab, selected: Boolean, group: () -> Unit, toggle: () -> Unit, overPreview: Boolean = false) {
    var menuOpen by remember { mutableStateOf(false) }
    Box {
        if (overPreview) {
            Box(Modifier.align(Alignment.Center).size(34.dp).background(MaterialTheme.colorScheme.surface.copy(alpha = .94f), GlassTokens.capsule))
        }
        CollectionOptions("Options for " + tab.displayTitle()) { menuOpen = true }
        DropdownMenu(menuOpen, { menuOpen = false }) {
            DropdownMenuItem(text = { Text(if (tab.pinned) "Unpin" else "Pin") }, onClick = {
                menuOpen = false
                tab.pinned = !tab.pinned
            })
            DropdownMenuItem(text = { Text("Group") }, onClick = {
                menuOpen = false
                group()
            })
            DropdownMenuItem(text = { Text(if (selected) "Deselect" else "Select") }, onClick = {
                menuOpen = false
                toggle()
            })
        }
    }
}

@Composable
private fun PreviewMark(glyph: Glyph) {
    val colors = MaterialTheme.colorScheme
    Box(Modifier.size(62.dp).background(colors.primary.copy(alpha = .12f), GlassTokens.capsule), contentAlignment = Alignment.Center) {
        DinoGlyph(glyph, colors.primary)
    }
}

@Composable
private fun SelectionCheck(color: Color) {
    Canvas(Modifier.size(18.dp)) {
        val elbow = Offset(size.width * .4f, size.height * .73f)
        drawLine(color, Offset(size.width * .14f, size.height * .48f), elbow, 2.dp.toPx(), StrokeCap.Round)
        drawLine(color, elbow, Offset(size.width * .86f, size.height * .24f), 2.dp.toPx(), StrokeCap.Round)
    }
}

@Composable
private fun TabLayoutButton(list: Boolean, changeView: () -> Unit) {
    val ink = MaterialTheme.colorScheme.onSurface
    IconButton(changeView, Modifier.semantics { contentDescription = if (list) "Show tab grid" else "Show tab list" }) {
        Canvas(Modifier.size(20.dp)) {
            if (list) {
                val cell = Size(7.5.dp.toPx(), 7.5.dp.toPx())
                for (row in 0..1) {
                    for (column in 0..1) {
                        drawRoundRect(ink, Offset(column * 12.dp.toPx(), row * 12.dp.toPx()), cell, CornerRadius(2.dp.toPx()), style = Stroke(1.7.dp.toPx()))
                    }
                }
            } else {
                for (row in 0..2) {
                    val y = (3 + 7 * row).dp.toPx()
                    drawCircle(ink, 1.6.dp.toPx(), Offset(1.dp.toPx(), y))
                    drawLine(ink, Offset(6.dp.toPx(), y), Offset(19.dp.toPx(), y), 1.9.dp.toPx(), StrokeCap.Round)
                }
            }
        }
    }
}
