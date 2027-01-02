package com.shubh26000.dinobrowser.browser

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassDialog
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.glass.GlassToggle
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.glass.rememberGlassEngine
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import kotlinx.coroutines.delay

@Composable
internal fun SettingsScreen(
    preferences: Preferences,
    target: String?,
    onTarget: (String?) -> Unit,
    change: ((Preferences) -> Preferences) -> Unit,
    command: (SettingCommand) -> Unit,
    modifier: Modifier,
    showUpdates: Boolean = false,
    privateMode: Boolean = false,
    defaultBrowser: Boolean = false,
    updateAvailable: Boolean = false,
    webViewVersion: Int = 0,
    close: () -> Unit = {}
) {
    val strings = androidx.compose.ui.platform.LocalResources.current
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val wide = configuration.screenWidthDp >= 600 &&
        (configuration.fontScale < 1.5f || configuration.screenWidthDp >= 920)
    val lookup: (Int) -> String = { strings.getString(it) }
    val debug = context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0
    val linked = target?.let(SettingsRegistry::find)?.takeIf { SettingsRegistry.visible(it, showUpdates, privateMode, debug) }
    var section by rememberSaveable { mutableStateOf<String?>(null) }
    var searching by rememberSaveable { mutableStateOf(false) }
    var requestedSearch by remember { mutableStateOf(false) }
    val searchFocus = remember { FocusRequester() }
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
    val searchField = rememberTextFieldState()
    val query = searchField.text.toString()
    var recent by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var modified by rememberSaveable { mutableStateOf(false) }
    var showSettingsTools by rememberSaveable { mutableStateOf(false) }
    var sectionActions by remember { mutableStateOf(false) }
    var highlight by remember { mutableStateOf<String?>(null) }
    var choice by remember { mutableStateOf<Setting?>(null) }
    var reset by remember { mutableStateOf<(() -> Unit)?>(null) }
    val homeState = rememberLazyListState()
    val detailState = rememberLazyListState()
    val sectionList = section == null && !searching && !modified
    val state = if (sectionList) homeState else detailState
    val all = remember(query, showUpdates, privateMode, debug) {
        SettingsRegistry.search(query, lookup).filter { SettingsRegistry.visible(it, showUpdates, privateMode, debug) }
    }
    val sections = SettingsRegistry.groups.filterKeys { section ->
        SettingsRegistry.entries.any { it.group == section && SettingsRegistry.visible(it, showUpdates, privateMode, debug) }
    }
    val rows = all.filter { (!searching || query.isNotBlank()) && (section == null || searching || it.group == section) && (!modified || it.modified(preferences)) }
        .let { entries ->
            if (searching || section == null) {
                entries
            } else {
                entries.sortedWith(
                    compareBy<Setting> { it.page != "Theme and glass" && it.page != "Updates" && it.page != "Shields" }.thenBy { it.page }
                )
            }
        }
    val quality = LocalGlassQuality.current

    LaunchedEffect(target) {
        if (target == null) return@LaunchedEffect
        if (linked == null) {
            onTarget(null)
            return@LaunchedEffect
        }
        section = linked.group
        searching = false
        searchField.clearText()
        modified = false
        highlight = linked.path
        onTarget(null)
    }
    LaunchedEffect(query) {
        if (searching) detailState.requestScrollToItem(0)
    }
    LaunchedEffect(requestedSearch, searching) {
        if (requestedSearch && searching) {
            searchFocus.requestFocus()
            keyboard?.show()
            requestedSearch = false
        }
    }
    LaunchedEffect(highlight, rows, section, searching) {
        if (section == null || searching) return@LaunchedEffect
        val index = rows.indexOfFirst { it.path == highlight }
        if (index >= 0) {
            state.requestScrollToItem(index + 1)
            delay(1150)
            highlight = null
        }
    }
    fun backToOverview() {
        sectionActions = false
        keyboard?.hide()
        focusManager.clearFocus()
        searchField.clearText()
        if (!searching && !modified) {
            section = null
            highlight = null
        }
        searching = false
        modified = false
    }
    BackHandler(enabled = !sectionList, onBack = ::backToOverview)

    fun select(next: String) {
        sectionActions = false
        keyboard?.hide()
        focusManager.clearFocus()
        detailState.requestScrollToItem(0)
        section = next
        highlight = null
        searching = false
        searchField.clearText()
        modified = false
    }
    fun keepSearch() {
        val term = query.trim()
        if (term.isNotEmpty()) recent = ArrayList((listOf(term) + recent).distinct().take(5))
    }

    val highContrast = preferences.theme == BrowserTheme.HighContrast
    val engine = if (highContrast || quality.privateMode) null else rememberGlassEngine()
    BrowserGlassScene(modifier.fillMaxSize(), highContrast, engine, settings = true) {
        Column(
            Modifier.fillMaxSize().onPreviewKeyEvent { event ->
                if (event.type == KeyEventType.KeyDown && event.key == Key.Slash && !searching) {
                    requestedSearch = true
                    searching = true
                    true
                } else {
                    false
                }
            }
        ) {
            Column(Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 6.dp)) {
                Row(
                    Modifier.fillMaxWidth().padding(bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (!sectionList) DinoIconButton(Glyph.Back, "Back to settings", onClick = ::backToOverview)
                    Text(
                        when {
                            searching -> "Settings"
                            modified -> stringResource(R.string.panel_modified)
                            section != null -> lookup(sections.getValue(checkNotNull(section)))
                            else -> "Settings"
                        },
                        Modifier.weight(1f).padding(start = if (sectionList) 6.dp else 0.dp).semantics { heading() },
                        style = if (sectionList && configuration.fontScale <= 1.3f) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold
                    )
                    if (sectionList) {
                        GlassButton({
                            detailState.requestScrollToItem(0)
                            modified = true
                        }) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(stringResource(R.string.panel_modified), style = MaterialTheme.typography.labelLarge)
                                Text(
                                    all.count { it.modified(preferences) }.toString(),
                                    Modifier.background(MaterialTheme.colorScheme.onSurface.copy(alpha = .12f), GlassTokens.capsule).padding(horizontal = 8.dp, vertical = 3.dp),
                                    style = MaterialTheme.typography.labelMedium
                                )
                            }
                        }
                    }
                    if (section != null && !searching) {
                        Box {
                            DinoIconButton(Glyph.Menu, "Section options") { sectionActions = true }
                            DropdownMenu(sectionActions, { sectionActions = false }) {
                                PreferBrowserRefreshRate()
                                val anchors = rows.map(Setting::page).filter(String::isNotEmpty).distinct()
                                if (anchors.size > 1) {
                                    anchors.forEach { anchor ->
                                        DropdownMenuItem(text = { Text(anchor) }, onClick = {
                                            sectionActions = false
                                            state.requestScrollToItem(rows.indexOfFirst { it.page == anchor } + 1)
                                        })
                                    }
                                    HorizontalDivider()
                                }
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.panel_modified)) },
                                    onClick = {
                                        sectionActions = false
                                        modified = !modified
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.panel_reset_section)) },
                                    onClick = {
                                        sectionActions = false
                                        val entries = all.filter { it.group == section }
                                        reset = { change { p -> entries.fold(p) { acc, row -> row.reset(acc) } } }
                                    }
                                )
                            }
                        }
                    }
                    DinoIconButton(Glyph.Close, "Return to browser", onClick = close)
                }
                SettingsGlassPanel(Modifier.fillMaxWidth().testTag("settings-glass-header"), GlassTokens.capsule, engine) {
                    val label = stringResource(R.string.panel_search_settings)
                    val colors = MaterialTheme.colorScheme
                    if (searching) {
                        CollectionSearch(searchField, label, "Clear search", Modifier.focusRequester(searchFocus), onGlass = true)
                    } else {
                        GlassButton({
                            requestedSearch = true
                            searching = true
                            detailState.requestScrollToItem(0)
                        }, Modifier.fillMaxWidth().heightIn(min = 50.dp)) {
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                DinoGlyph(Glyph.Search, colors.primary)
                                Text(label, style = MaterialTheme.typography.bodyLarge, color = colors.onSurface.copy(alpha = .8f))
                            }
                        }
                    }
                }
            }
            Row(
                Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (wide && !sectionList && !searching && !modified) {
                    SettingsGlassPanel(
                        Modifier.widthIn(max = 240.dp).weight(.34f).padding(start = GlassTokens.margin, bottom = GlassTokens.margin),
                        shape = RoundedCornerShape(22.dp)
                    ) {
                        LazyColumn {
                            items(sections.keys.toList()) { id ->
                                Text(
                                    lookup(sections.getValue(id)),
                                    Modifier.fillMaxWidth()
                                        .background(if (id == section) MaterialTheme.colorScheme.onSurface.copy(alpha = .075f) else Color.Transparent)
                                        .clickable { select(id) }.padding(horizontal = 14.dp, vertical = 14.dp),
                                    style = MaterialTheme.typography.labelLarge
                                )
                            }
                        }
                    }
                }
                val list: @Composable (Modifier) -> Unit = { listModifier ->
                    LazyColumn(
                        listModifier,
                        state = state,
                        contentPadding = PaddingValues(bottom = 10.dp)
                    ) {
                        if (sectionList) {
                            item(key = "settings-shortcuts") {
                                SettingsShortcuts(
                                    preferences,
                                    showUpdates && !privateMode,
                                    !privateMode,
                                    updateAvailable,
                                    onEngine = { choice = SettingsRegistry.find("general/engine") },
                                    onStart = { command(SettingCommand.Start) },
                                    onUpdates = { command(SettingCommand.Updates) }
                                )
                            }
                            SettingsRegistry.clusters.forEach { (cluster, ids) ->
                                val available = ids.filter { it in sections }
                                if (available.isNotEmpty()) {
                                    item {
                                        SettingsHeading(cluster)
                                        SettingsGlassPanel(
                                            Modifier.fillMaxWidth().padding(horizontal = GlassTokens.margin, vertical = 4.dp),
                                            shape = RoundedCornerShape(22.dp)
                                        ) {
                                            Column {
                                                available.forEachIndexed { index, id ->
                                                    if (index > 0) {
                                                        HorizontalDivider(Modifier.padding(start = 62.dp, end = 14.dp), color = MaterialTheme.colorScheme.onSurface.copy(alpha = .1f))
                                                    }
                                                    SettingsGroupRow(id, lookup(sections.getValue(id)), preferences, open = { select(id) }) {
                                                        val entries = all.filter { it.group == id }
                                                        reset = { change { p -> entries.fold(p) { previous, entry -> entry.reset(previous) } } }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            item {
                                TextButton(onClick = { showSettingsTools = !showSettingsTools }, modifier = Modifier.padding(horizontal = GlassTokens.margin)) {
                                    Text(if (showSettingsTools) "Hide settings tools" else "Settings tools")
                                }
                                if (showSettingsTools) {
                                    SettingsQuickControls(preferences, change, ::select)
                                    if (!privateMode) SettingsCheckup(defaultBrowser, updateAvailable, webViewVersion, preferences, command)
                                }
                            }
                        } else {
                            item {
                                if (!searching) {
                                    if (section == "appearance") {
                                        quality.reason?.let { Text("Glass is reduced because $it.", Modifier.padding(horizontal = DinoMetrics.gutter)) }
                                    }
                                } else if (query.isBlank()) {
                                    if (recent.isNotEmpty()) SettingsHeading(stringResource(R.string.panel_recent_searches))
                                    (recent + listOf("theme", "Shields", "Sound")).distinct().forEach { term ->
                                        TextButton(onClick = { searchField.setTextAndPlaceCursorAtEnd(term) }) { Text(term) }
                                    }
                                }
                            }
                            if (rows.isEmpty() && (!searching || query.isNotBlank())) item { SettingsHeading(if (modified && !searching) "All settings are at their defaults" else stringResource(R.string.panel_no_results)) }
                            itemsIndexed(rows, key = { _, row -> row.path }) { index, entry ->
                                if (!searching && entry.page.isNotEmpty() && (index == 0 || rows[index - 1].page != entry.page)) {
                                    SettingsHeading(entry.page)
                                }
                                if (index > 0 && (searching || rows[index - 1].page == entry.page)) {
                                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = MaterialTheme.colorScheme.onSurface.copy(alpha = .09f))
                                }
                                val enabled = entry.enabled(preferences)
                                val activate = {
                                    keepSearch()
                                    when (val c = entry.control) {
                                        is SettingControl.Toggle -> if (enabled) change { c.set(it, !c.get(it)) } else Unit
                                        is SettingControl.Choice -> {
                                            keyboard?.hide()
                                            choice = entry
                                        }
                                        is SettingControl.Command -> {
                                            keyboard?.hide()
                                            focusManager.clearFocus()
                                            command(c.value)
                                        }
                                        is SettingControl.Range, SettingControl.Information -> Unit
                                    }
                                }
                                val color = if (entry.path == highlight) MaterialTheme.colorScheme.primary.copy(alpha = .12f) else Color.Transparent
                                ListItem(
                                    colors = ListItemDefaults.colors(containerColor = Color.Transparent),
                                    modifier = Modifier.background(color).then(
                                        if (entry.control == SettingControl.Information) {
                                            Modifier
                                        } else {
                                            Modifier.combinedClickable(
                                                enabled = enabled,
                                                onClick = activate,
                                                onLongClick = if (entry.storageKey != null) ({ reset = { change(entry::reset) } }) else null
                                            )
                                        }
                                    ),
                                    supportingContent = {
                                        if (searching) Text(SettingsRegistry.breadcrumb(entry, lookup), style = MaterialTheme.typography.labelSmall)
                                        Text(emphasize(lookup(entry.summary), query, MaterialTheme.colorScheme.primary), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface.copy(alpha = .76f))
                                        if (!enabled) Text(stringResource(R.string.panel_dependency))
                                    },
                                    trailingContent = {
                                        when (val c = entry.control) {
                                            is SettingControl.Toggle -> GlassToggle(
                                                c.get(preferences),
                                                if (enabled) {
                                                    (
                                                        { value ->
                                                            keepSearch()
                                                            change { c.set(it, value) }
                                                        }
                                                        )
                                                } else {
                                                    null
                                                },
                                                enabled = enabled
                                            )
                                            is SettingControl.Choice -> Text(c.options.first { it.selected(preferences) }.label)
                                            SettingControl.Information -> Unit
                                            is SettingControl.Command -> Icon(painterResource(R.drawable.settings_next), null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurface.copy(alpha = .6f))
                                            is SettingControl.Range -> if (entry.id != "glass-intensity") {
                                                val unit = when (entry.storageKey) {
                                                    "gestureDistance" -> " dp"
                                                    "soundPreamp" -> " dB"
                                                    else -> "%"
                                                }
                                                Text(c.get(preferences).toString() + unit)
                                            }
                                        }
                                    }
                                ) {
                                    val title = lookup(entry.accessibilityLabel)
                                    Column {
                                        Text(emphasize(title, query, MaterialTheme.colorScheme.primary), style = MaterialTheme.typography.titleMedium)
                                        if (entry.modified(preferences)) Text("Modified", style = MaterialTheme.typography.labelSmall)
                                    }
                                }
                                if (!enabled) {
                                    TextButton(
                                        onClick = {
                                            val parent = when (entry.section) {
                                                "start-page" -> "start-page/clock"
                                                else -> "shields/enabled"
                                            }
                                            onTarget(parent)
                                        },
                                        modifier = Modifier.padding(horizontal = DinoMetrics.gutter)
                                    ) { Text(stringResource(R.string.panel_unlock)) }
                                }
                                val range = entry.control as? SettingControl.Range
                                if (range != null && entry.id == "glass-intensity") {
                                    GlassIntensityControl(preferences, change, Modifier.padding(horizontal = DinoMetrics.gutter))
                                } else if (range != null && enabled) {
                                    var value by remember(entry.path, range.get(preferences)) { mutableFloatStateOf(range.get(preferences).toFloat()) }
                                    GlassSlider(
                                        value,
                                        { value = it },
                                        range = range.bounds.first.toFloat()..range.bounds.last.toFloat(),
                                        modifier = Modifier.padding(horizontal = DinoMetrics.gutter),
                                        finish = {
                                            keepSearch()
                                            change { range.set(it, value.toInt()) }
                                        }
                                    )
                                }
                            }
                        }
                    }
                }
                if (sectionList) {
                    list(Modifier.weight(1f).fillMaxHeight())
                } else {
                    SettingsGlassPanel(
                        Modifier.weight(1f).fillMaxHeight()
                            .padding(start = if (wide && !searching && !modified) 0.dp else GlassTokens.margin, end = GlassTokens.margin, bottom = GlassTokens.margin)
                            .testTag("settings-glass-detail"),
                        shape = RoundedCornerShape(24.dp)
                    ) {
                        list(Modifier.fillMaxSize())
                    }
                }
            }
        }
    }
    choice?.let { selected ->
        val options = (selected.control as SettingControl.Choice).options
        GlassDialog(
            dismiss = { choice = null },
            title = lookup(selected.title),
            body = {
                PreferBrowserRefreshRate()
                LazyColumn(Modifier.heightIn(max = 400.dp)) {
                    items(options) { option ->
                        ListItem(
                            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
                            modifier = Modifier.combinedClickable(onClick = {
                                change(option.apply)
                                choice = null
                            }),
                            leadingContent = { RadioButton(option.selected(preferences), onClick = null) }
                        ) { Text(option.label) }
                    }
                }
            }
        ) { TextButton(onClick = { choice = null }) { Text(stringResource(R.string.panel_done)) } }
    }
    reset?.let {
        ConfirmChange(R.string.panel_reset, null, { reset = null }) {
            it()
            reset = null
        }
    }
}

@Composable
internal fun SettingsHeading(title: String) {
    Text(
        title,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier
            .padding(start = 22.dp, top = 14.dp, bottom = 4.dp).semantics { heading() }
    )
}

@Composable
internal fun ConfirmChange(title: Int, message: Int?, dismiss: () -> Unit, confirmText: Int = R.string.panel_confirm, confirm: () -> Unit) {
    val body: (@Composable () -> Unit)? = message?.let { text -> { Text(stringResource(text)) } }
    GlassDialog(dismiss, stringResource(title), body) {
        TextButton(onClick = dismiss) { Text(stringResource(R.string.panel_cancel)) }
        Button(onClick = confirm) { Text(stringResource(confirmText)) }
    }
}

private fun emphasize(value: String, search: String, accent: Color): AnnotatedString = buildAnnotatedString {
    append(value)
    val term = search.trim()
    val start = if (term.isEmpty()) -1 else value.indexOf(term, ignoreCase = true)
    if (start >= 0) addStyle(SpanStyle(color = accent, fontWeight = FontWeight.Bold), start, start + term.length)
}
