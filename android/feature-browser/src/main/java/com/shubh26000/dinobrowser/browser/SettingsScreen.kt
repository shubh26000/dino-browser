package com.shubh26000.dinobrowser.browser

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.ui.DinoMetrics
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
    privateMode: Boolean = false
) {
    val context = LocalContext.current
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    val lookup: (Int) -> String = { context.getString(it) }
    val linked = target?.let(SettingsRegistry::find)
    var section by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var recent by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var modified by rememberSaveable { mutableStateOf(false) }
    var highlight by remember { mutableStateOf<String?>(null) }
    var choice by remember { mutableStateOf<Setting?>(null) }
    var reset by remember { mutableStateOf<(() -> Unit)?>(null) }
    val state = rememberLazyListState()
    val all = remember(query, showUpdates, privateMode) {
        SettingsRegistry.search(query, lookup).filter { SettingsRegistry.visible(it, showUpdates, privateMode) }
    }
    val sections = SettingsRegistry.sections.filterKeys { section ->
        SettingsRegistry.entries.any { it.section == section && SettingsRegistry.visible(it, showUpdates, privateMode) }
    }
    val rows = all.filter { (section == null || query.isNotBlank() || it.section == section) && (!modified || it.modified(preferences)) }
    val sectionList = !wide && section == null && query.isBlank() && !modified

    LaunchedEffect(target) {
        if (linked == null) return@LaunchedEffect
        section = linked.section
        query = ""
        modified = false
        highlight = linked.path
        onTarget(null)
    }
    LaunchedEffect(highlight, rows) {
        val index = rows.indexOfFirst { it.path == highlight }
        if (index >= 0) {
            state.scrollToItem(index + 1)
            delay(1150)
            highlight = null
        }
    }
    BackHandler(enabled = section != null || query.isNotBlank() || modified) {
        query = ""
        section = null
        modified = false
    }

    fun select(next: String) {
        section = next
        query = ""
        modified = false
    }
    fun keepSearch() {
        val term = query.trim()
        if (term.isNotEmpty()) recent = ArrayList((listOf(term) + recent).distinct().take(5))
    }

    Column(modifier.fillMaxSize()) {
        OutlinedTextField(
            query,
            { query = it },
            singleLine = true,
            label = { Text(stringResource(R.string.panel_search_settings)) },
            modifier = Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter)
        )
        Row(Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter), horizontalArrangement = Arrangement.SpaceBetween) {
            FilterChip(modified, { modified = !modified }, { Text(stringResource(R.string.panel_modified)) })
            if (section != null) {
                TextButton(onClick = {
                    reset = { change { p -> SettingsRegistry.entries.filter { it.section == section }.fold(p) { acc, row -> row.reset(acc) } } }
                }) { Text(stringResource(R.string.panel_reset_section)) }
            }
        }
        Row(Modifier.weight(1f)) {
            if (wide && query.isBlank() && !modified) {
                LazyColumn(Modifier.widthIn(max = 240.dp).weight(.34f)) {
                    items(sections.keys.toList()) { id ->
                        TextButton(onClick = { select(id) }, modifier = Modifier.fillMaxWidth()) {
                            Text(lookup(SettingsRegistry.sections.getValue(id)))
                        }
                    }
                }
                VerticalDivider()
            }
            LazyColumn(Modifier.weight(1f).fillMaxHeight(), state = state) {
                if (sectionList || (wide && section == null && query.isBlank() && !modified)) {
                    if (recent.isNotEmpty()) {
                        item { SettingsHeading(stringResource(R.string.panel_recent_searches)) }
                        items(recent) { item -> TextButton(onClick = { query = item }) { Text(item) } }
                    }
                    items(sections.entries.toList()) { (id, label) ->
                        val changed = SettingsRegistry.entries.count { it.section == id && it.modified(preferences) }
                        ListItem(
                            modifier = Modifier.combinedClickable(onClick = { select(id) }, onLongClick = {
                                reset = { change { p -> SettingsRegistry.entries.filter { it.section == id }.fold(p) { a, row -> row.reset(a) } } }
                            }),
                            supportingContent = { Text(stringResource(R.string.panel_control_count, if (modified) changed else SettingsRegistry.entries.count { it.section == id })) },
                            trailingContent = { Text("›") }
                        ) { Text(lookup(label), modifier = Modifier.semantics { heading() }) }
                    }
                } else {
                    item { SettingsHeading(section?.let { lookup(SettingsRegistry.sections.getValue(it)) } ?: stringResource(R.string.panel_search_settings)) }
                    if (rows.isEmpty()) item { SettingsHeading(stringResource(R.string.panel_no_results)) }
                    items(rows, key = Setting::path) { entry ->
                        val index = rows.indexOf(entry)
                        if (query.isNotBlank() && (index == 0 || rows[index - 1].section != entry.section)) {
                            SettingsHeading(lookup(SettingsRegistry.sections.getValue(entry.section)))
                        }
                        val enabled = entry.enabled(preferences)
                        val activate = {
                            keepSearch()
                            when (val c = entry.control) {
                                is SettingControl.Toggle -> if (enabled) change { c.set(it, !c.get(it)) } else Unit
                                is SettingControl.Choice -> choice = entry
                                is SettingControl.Command -> command(c.value)
                                is SettingControl.Range -> Unit
                            }
                        }
                        val color = if (entry.path == highlight) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
                        ListItem(
                            modifier = Modifier.background(color).combinedClickable(
                                enabled = enabled,
                                onClick = activate,
                                onLongClick = if (entry.storageKey != null) ({ reset = { change(entry::reset) } }) else null
                            ),
                            supportingContent = {
                                Text(emphasize(lookup(entry.summary), query, MaterialTheme.colorScheme.primary))
                                if (!enabled) Text(stringResource(R.string.panel_dependency))
                            },
                            trailingContent = {
                                when (val c = entry.control) {
                                    is SettingControl.Toggle -> Switch(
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
                                    is SettingControl.Command -> if (c.value != SettingCommand.Session) Text("›")
                                    is SettingControl.Range -> Text(c.get(preferences).toString() + if (entry.path == "gestures/distance") " dp" else "%")
                                }
                            }
                        ) { Text(emphasize(lookup(entry.accessibilityLabel), query, MaterialTheme.colorScheme.primary)) }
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
                        if (range != null) {
                            var value by remember(entry.path, range.get(preferences)) { mutableFloatStateOf(range.get(preferences).toFloat()) }
                            Slider(
                                value,
                                { value = it },
                                valueRange = range.bounds.first.toFloat()..range.bounds.last.toFloat(),
                                modifier = Modifier.padding(horizontal = DinoMetrics.gutter),
                                onValueChangeFinished = {
                                    keepSearch()
                                    change { range.set(it, value.toInt()) }
                                }
                            )
                        }
                    }
                }
            }
        }
    }
    choice?.let { selected ->
        val options = (selected.control as SettingControl.Choice).options
        AlertDialog(
            onDismissRequest = { choice = null },
            title = { Text(lookup(selected.title)) },
            text = {
                LazyColumn(Modifier.heightIn(max = 400.dp)) {
                    items(options) { option ->
                        ListItem(
                            modifier = Modifier.combinedClickable(onClick = {
                                change(option.apply)
                                choice = null
                            }),
                            leadingContent = { RadioButton(option.selected(preferences), onClick = null) }
                        ) { Text(option.label) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { choice = null }) { Text(stringResource(R.string.panel_done)) } }
        )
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
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier
            .padding(horizontal = DinoMetrics.gutter, vertical = DinoMetrics.compact).semantics { heading() }
    )
}

@Composable
internal fun ConfirmChange(title: Int, message: Int?, dismiss: () -> Unit, confirmText: Int = R.string.panel_confirm, confirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = dismiss,
        title = { Text(stringResource(title)) },
        text = message?.let { text -> { Text(stringResource(text)) } },
        dismissButton = { TextButton(onClick = dismiss) { Text(stringResource(R.string.panel_cancel)) } },
        confirmButton = { Button(onClick = confirm) { Text(stringResource(confirmText)) } }
    )
}

private fun emphasize(value: String, search: String, accent: Color): AnnotatedString = buildAnnotatedString {
    append(value)
    val term = search.trim()
    val start = if (term.isEmpty()) -1 else value.indexOf(term, ignoreCase = true)
    if (start >= 0) addStyle(SpanStyle(color = accent, fontWeight = FontWeight.Bold), start, start + term.length)
}
