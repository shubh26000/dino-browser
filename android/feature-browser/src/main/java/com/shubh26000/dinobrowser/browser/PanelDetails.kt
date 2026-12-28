package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.ToolbarSlot
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMetrics
import kotlin.math.roundToInt

internal enum class BrowserOverlay { Panel, Shields, Sound, Toolbar, Tiles, MenuEditor, Catalog, NewTab, Tabs, Updates, Storage, Sites, SoundReset, Start, GestureSetup, Security, Extensions, Filters, Diagnostics, Presets }

@Composable
internal fun PanelEditor(toolbar: Boolean, p: Preferences, change: ((Preferences) -> Preferences) -> Unit, close: () -> Unit) {
    var replacement by remember { mutableStateOf<ToolbarSlot?>(null) }
    OverlaySurface(stringResource(if (toolbar) R.string.panel_toolbar else R.string.panel_tiles), p, Detent.Full, {}, close) {
        if (toolbar) {
            Text(stringResource(R.string.panel_five_slots), Modifier.padding(horizontal = DinoMetrics.gutter))
            Row(Modifier.fillMaxWidth().padding(DinoMetrics.compact), horizontalArrangement = Arrangement.SpaceEvenly) {
                p.toolbar.forEach { DinoGlyph(it.glyph(), MaterialTheme.colorScheme.primary) }
            }
            TextButton(onClick = { change { it.copy(toolbar = ToolbarSlot.default) } }) { Text(stringResource(R.string.panel_reset)) }
            LazyColumn {
                itemsIndexed(p.toolbar, key = { _, slot -> slot.name }) { index, slot ->
                    val locked = slot == ToolbarSlot.Menu || slot == ToolbarSlot.Tabs
                    EditorRow(slot.title(), index, p.toolbar.lastIndex, {
                        change { latest -> latest.copy(toolbar = move(latest.toolbar, slot, it)) }
                    }, if (locked) null else ({ replacement = slot }), if (locked) R.string.panel_locked else null)
                }
            }
        } else {
            TextButton(onClick = { change { it.copy(tiles = PanelTile.default) } }) { Text(stringResource(R.string.panel_reset)) }
            LazyColumn {
                itemsIndexed(p.tiles, key = { _, tile -> tile.name }) { index, tile ->
                    EditorRow(tile.title(), index, p.tiles.lastIndex, {
                        change { latest -> latest.copy(tiles = move(latest.tiles, tile, it)) }
                    }, { change { it.copy(tiles = it.tiles - tile) } }, R.string.panel_hide)
                }
                val hidden = PanelTile.entries.filter { it !in p.tiles }
                itemsIndexed(hidden, key = { _, tile -> tile.name }) { _, tile ->
                    ListItem(trailingContent = {
                        TextButton(onClick = { change { it.copy(tiles = (it.tiles + tile).distinct()) } }) {
                            Text(stringResource(R.string.panel_show))
                        }
                    }) { Text(stringResource(tile.title())) }
                }
            }
        }
    }
    replacement?.let { old ->
        AlertDialog(
            onDismissRequest = { replacement = null },
            title = { Text(stringResource(R.string.panel_replace)) },
            text = {
                LazyColumn(Modifier.heightIn(max = 340.dp)) {
                    val available = ToolbarSlot.entries.filter { it !in p.toolbar }
                    itemsIndexed(available) { _, next ->
                        ListItem(
                            modifier = Modifier.clickable {
                                change { it.copy(toolbar = ToolbarSlot.normalize(it.toolbar.map { item -> if (item == old) next else item })) }
                                replacement = null
                            }
                        ) { Text(stringResource(next.title())) }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { replacement = null }) { Text(stringResource(R.string.panel_cancel)) } }
        )
    }
}

@Composable
private fun EditorRow(title: Int, index: Int, last: Int, move: (Int) -> Unit, action: (() -> Unit)?, label: Int?) {
    val onMove by rememberUpdatedState(move)
    ListItem(
        leadingContent = {
            Box(
                Modifier.size(48.dp).pointerInput(index) {
                    var offset = 0f
                    val rowSize = 56.dp.toPx()
                    detectDragGesturesAfterLongPress(
                        onDragStart = { offset = 0f },
                        onDragEnd = { onMove((offset / rowSize).roundToInt()) },
                        onDrag = { change, amount ->
                            change.consume()
                            offset += amount.y
                        }
                    )
                }
            ) { Text("≡", Modifier.padding(12.dp)) }
        },
        trailingContent = {
            Row {
                TextButton(
                    onClick = { move(-1) },
                    enabled = index > 0,
                    modifier = Modifier.accessibleLabel(R.string.panel_up)
                ) { Text("↑") }
                TextButton(
                    onClick = { move(1) },
                    enabled = index < last,
                    modifier = Modifier.accessibleLabel(R.string.panel_down)
                ) { Text("↓") }
                if (action != null && label != null) TextButton(onClick = action) { Text(stringResource(label)) }
            }
        },
        modifier = if (action != null && label == null) Modifier.clickable(onClick = action) else Modifier,
        supportingContent = if (action == null && label != null) ({ Text(stringResource(label)) }) else null
    ) { Text(stringResource(title), maxLines = 2, overflow = TextOverflow.Ellipsis) }
}

@Composable
internal fun Modifier.accessibleLabel(label: Int): Modifier {
    val message = stringResource(label)
    return this.then(Modifier.semantics { contentDescription = message })
}

internal fun <T> move(items: List<T>, item: T, offset: Int): List<T> {
    val index = items.indexOf(item)
    if (index < 0 || offset == 0) return items
    val to = (index + offset).coerceIn(items.indices)
    return items.toMutableList().apply {
        removeAt(index)
        add(to, item)
    }
}

@Composable
internal fun ShieldsSheet(
    p: Preferences,
    host: String,
    stats: ShieldStats,
    dismiss: () -> Unit,
    settings: () -> Unit,
    set: ((SitePreferences) -> SitePreferences) -> Unit,
    reload: () -> Unit,
    forget: (() -> Unit)?,
    backdrop: com.shubh26000.dinobrowser.glass.GlassBackdrop? = null
) {
    val saved = p.sites[host] ?: SitePreferences()
    val policy = ShieldPolicy.resolve(p, saved)
    var expanded by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf(false) }
    var confirmReset by remember { mutableStateOf(false) }

    fun update(change: (SitePreferences) -> SitePreferences) {
        pending = true
        set(change)
    }

    OverlaySurface(stringResource(R.string.panel_shields), p, Detent.Full, {}, dismiss, anchored = false, backdrop = backdrop) {
        LazyColumn(contentPadding = PaddingValues(bottom = 16.dp)) {
            item {
                PreferenceToggle(R.string.panel_shields_site, policy.enabled, saved.shields != null, true) { value -> update { it.copy(shields = value) } }
                SettingsHeading(host)
                com.shubh26000.dinobrowser.glass.GlassSegmented(
                    com.shubh26000.dinobrowser.data.ShieldsLevel.entries.map { it.name },
                    policy.level.ordinal,
                    { index ->
                        val level = com.shubh26000.dinobrowser.data.ShieldsLevel.entries[index]
                        update { it.copy(shields = level != com.shubh26000.dinobrowser.data.ShieldsLevel.Off, aggressive = level == com.shubh26000.dinobrowser.data.ShieldsLevel.Aggressive) }
                    },
                    Modifier.padding(horizontal = 12.dp)
                )
                if (policy.aggressive) Text(stringResource(R.string.glass_shields_level_summary), Modifier.padding(horizontal = 16.dp))
                ShieldCount(R.string.panel_ads_count, stats.blocked)
                ShieldCount(R.string.panel_params_count, stats.removed)
                ShieldCount(R.string.panel_upgrades_count, stats.upgraded)
                ListItem(trailingContent = { Text(stringResource(if (policy.enabled && policy.thirdParty) R.string.panel_blocked_by_cookie else R.string.panel_allowed_cookie)) }) {
                    Text(stringResource(R.string.panel_cookie_status))
                }
                ListItem(modifier = Modifier.clickable { expanded = !expanded }, trailingContent = { Text(if (expanded) "−" else "+") }) {
                    Text(stringResource(R.string.panel_blocked_list))
                }
            }
            if (expanded) {
                itemsIndexed(stats.domains.entries.toList()) { _, (domain, hits) ->
                    ListItem(supportingContent = { Text(stringResource(R.string.panel_blocked, hits)) }, trailingContent = {
                        TextButton(enabled = domain !in saved.allowedDomains, onClick = {
                            update { it.copy(allowedDomains = it.allowedDomains + domain) }
                        }) { Text(stringResource(R.string.panel_allow_site)) }
                    }) { Text(domain) }
                }
            }
            item {
                HorizontalDivider()
                PreferenceToggle(R.string.pref_shields_ads_and_trackers_title, policy.trackers, saved.trackers != null, policy.enabled) { value -> update { it.copy(trackers = value) } }
                PreferenceToggle(R.string.pref_shields_tracking_parameters_title, policy.tracking, saved.trackingParameters != null, policy.enabled) { value -> update { it.copy(trackingParameters = value) } }
                PreferenceToggle(R.string.pref_shields_https_first_title, policy.https, saved.https != null, policy.enabled) { value -> update { it.copy(https = value) } }
                PreferenceToggle(R.string.pref_shields_third_party_cookies_title, policy.thirdParty, saved.thirdPartyCookies != null, policy.enabled) { value -> update { it.copy(thirdPartyCookies = value) } }
                ListItem(
                    content = { Text("Block scripts on this site") },
                    supportingContent = { Text("Sound processing, page gestures and cosmetic filtering depend on scripts.") },
                    trailingContent = { com.shubh26000.dinobrowser.glass.GlassToggle(saved.blockScripts, { value -> update { it.copy(blockScripts = value) } }) }
                )
                if (pending) {
                    Button(onClick = {
                        reload()
                        pending = false
                    }, modifier = Modifier.padding(horizontal = DinoMetrics.gutter)) {
                        Text(stringResource(R.string.panel_reload_apply))
                    }
                }
                TextButton(onClick = { confirmReset = true }) { Text(stringResource(R.string.panel_reset_site)) }
                TextButton(onClick = settings) { Text(stringResource(R.string.panel_shields_settings)) }
                forget?.let { action -> TextButton(onClick = action) { Text("Forget this site") } }
            }
        }
    }
    if (confirmReset) {
        ConfirmChange(R.string.panel_reset_site, R.string.panel_reset_site_message, { confirmReset = false }) {
            update { it.copy(shields = null, trackers = null, trackingParameters = null, https = null, thirdPartyCookies = null, allowedDomains = emptySet(), aggressive = null, blockScripts = false) }
            confirmReset = false
        }
    }
}

@Composable
private fun ShieldCount(label: Int, count: Int) {
    ListItem(trailingContent = { Text(count.toString(), color = MaterialTheme.colorScheme.primary) }) { Text(stringResource(label)) }
}

@Composable
internal fun PreferenceToggle(title: Int, value: Boolean, override: Boolean, enabled: Boolean, change: (Boolean) -> Unit) {
    ListItem(
        supportingContent = { Text(stringResource(if (override) R.string.panel_overridden else R.string.panel_default)) },
        trailingContent = { Switch(value, change, enabled = enabled) },
        modifier = Modifier.clickable(enabled = enabled) { change(!value) }
    ) { Text(stringResource(title)) }
}
