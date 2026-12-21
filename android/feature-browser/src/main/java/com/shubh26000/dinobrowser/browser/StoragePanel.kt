package com.shubh26000.dinobrowser.browser

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.ListItem
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.ui.DinoMetrics

internal enum class ClearCategory(val title: Int) {
    History(R.string.storage_history),
    Cookies(R.string.storage_cookies),
    Cache(R.string.storage_cache),
    Sites(R.string.storage_site_rules),
    Audio(R.string.storage_curves)
}

internal enum class ClearRange(val title: Int, val duration: Long) {
    Hour(R.string.storage_range_hour, 3_600_000L),
    Day(R.string.storage_range_day, 86_400_000L),
    Week(R.string.storage_range_week, 604_800_000L),
    Month(R.string.storage_range_month, 2_419_200_000L),
    All(R.string.storage_range_all, Long.MAX_VALUE)
}

@Composable
internal fun StoragePanel(
    p: Preferences,
    library: BrowserRepository,
    close: () -> Unit,
    run: (suspend () -> Unit) -> Unit,
    clear: suspend (Set<ClearCategory>, ClearRange) -> Unit,
    reset: suspend () -> Unit,
    restart: () -> Unit,
    notify: (String) -> Unit
) {
    val strings = androidx.compose.ui.platform.LocalResources.current
    val context = LocalContext.current
    val estimate by produceState(emptyMap<String, Long>(), library) { value = library.storageEstimate() }
    var mode by remember { mutableStateOf<String?>(null) }
    var restoreUri by remember { mutableStateOf<Uri?>(null) }
    val password = remember { TextFieldState() }
    var phrase by remember { mutableStateOf("") }
    var range by remember { mutableStateOf(ClearRange.All) }
    var chosen by remember { mutableStateOf(setOf(ClearCategory.History)) }
    val exportHtml = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/html")) { target ->
        target?.let {
            run {
                library.exportBookmarks(it)
                notify(strings.getString(R.string.storage_saved))
            }
        }
    }
    val importHtml = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { input ->
        input?.let { run { notify(strings.getString(R.string.storage_imported, library.importBookmarks(it))) } }
    }
    val syncStatus by library.syncStatus.collectAsState()
    val pickFolder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { folder ->
        if (folder != null) {
            restoreUri = folder
            mode = "sync"
        }
    }
    val exportLinks = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { target ->
        val secret = CharArray(password.text.length) { password.text[it] }
        password.clearText()
        if (target == null) {
            secret.fill(0.toChar())
        } else {
            run {
                try {
                    library.exportLinks(target, secret)
                    notify(strings.getString(R.string.storage_saved))
                } finally {
                    secret.fill(0.toChar())
                }
            }
        }
    }
    val importLinks = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { input ->
        if (input != null) {
            restoreUri = input
            mode = "importLinks"
        }
    }
    val exportEncrypted = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { target ->
        val phrase = CharArray(password.text.length) { password.text[it] }
        password.clearText()
        if (target == null) {
            phrase.fill(0.toChar())
        } else {
            run {
                try {
                    library.exportBackup(target, phrase)
                    notify(strings.getString(R.string.storage_saved))
                } finally {
                    phrase.fill(0.toChar())
                }
            }
        }
    }
    val importEncrypted = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { input ->
        if (input != null) {
            restoreUri = input
            mode = "restore"
        }
    }
    OverlaySurface(stringResource(R.string.storage_action), p, Detent.Full, {}, close) {
        LazyColumn {
            item {
                Text(stringResource(R.string.storage_backup_info), Modifier.padding(DinoMetrics.gutter))
                SettingsHeading("Storage estimates")
                estimate.forEach { (label, bytes) ->
                    Text(
                        "$label · " + android.text.format.Formatter.formatShortFileSize(context, bytes),
                        modifier = Modifier.padding(horizontal = DinoMetrics.gutter)
                    )
                }
                ActionEntry(R.string.storage_export_bookmarks) { exportHtml.launch("Dino-bookmarks.html") }
                ActionEntry(R.string.storage_import_bookmarks) { importHtml.launch(arrayOf("text/html", "application/octet-stream")) }
                SettingsHeading("Transfer between devices")
                Text("Share encrypted bookmark titles and links with Dino on Windows, Mac or Android. Imports merge by URL.", Modifier.padding(DinoMetrics.gutter))
                ActionEntry(R.string.export_links) {
                    password.clearText()
                    mode = "exportLinks"
                }
                ActionEntry(R.string.import_links) {
                    password.clearText()
                    importLinks.launch(arrayOf("*/*"))
                }
                Text("Sync · $syncStatus. Choose a dedicated shared folder and the same passphrase on each device. All bookmark additions sync every 30 seconds while Dino runs. Deleted links may return on reconnect.", Modifier.padding(DinoMetrics.gutter))
                ActionEntry(R.string.sync_links) {
                    password.clearText()
                    pickFolder.launch(null)
                }
                ActionEntry(R.string.stop_sync_links) { library.stopSync() }
                SettingsHeading("Full Android backup")
                ActionEntry(R.string.storage_export_backup) {
                    mode = "export"
                    password.clearText()
                }
                ActionEntry(R.string.storage_import_backup) {
                    password.clearText()
                    importEncrypted.launch(arrayOf("application/octet-stream", "*/*"))
                }
                ActionEntry(R.string.storage_clear) { mode = "clear" }
                ActionEntry(R.string.storage_reset_browser) {
                    phrase = ""
                    mode = "reset"
                }
            }
        }
    }
    when (mode) {
        "sync", "exportLinks", "importLinks", "export", "restore" -> AlertDialog(
            onDismissRequest = {
                password.clearText()
                mode = null
            },
            title = {
                Text(
                    stringResource(
                        when (mode) {
                            "sync" -> R.string.sync_links
                            "importLinks" -> R.string.import_links
                            "exportLinks" -> R.string.export_links
                            "restore" -> R.string.storage_restore_confirm
                            else -> R.string.storage_export_backup
                        }
                    )
                )
            },
            text = {
                Column {
                    OutlinedSecureTextField(
                        state = password,
                        label = { Text(stringResource(R.string.storage_passphrase)) }
                    )
                    Text(stringResource(R.string.storage_passphrase_min))
                }
            },
            confirmButton = {
                Button(enabled = password.text.length >= 8 && (mode != "sync" || password.text.length <= 1024), onClick = {
                    val action = mode
                    mode = null
                    if (action == "sync") {
                        val secret = CharArray(password.text.length) { password.text[it] }
                        password.clearText()
                        try {
                            restoreUri?.let { library.startSync(it, secret) }
                        } finally {
                            secret.fill(0.toChar())
                        }
                        restoreUri = null
                    } else if (action == "exportLinks") {
                        exportLinks.launch("Dino-bookmarks.dinolinks")
                    } else if (action == "restore" || action == "importLinks") {
                        val input = restoreUri
                        val secret = CharArray(password.text.length) { password.text[it] }
                        password.clearText()
                        restoreUri = null
                        if (input != null) {
                            run {
                                try {
                                    if (action == "importLinks") {
                                        notify(strings.getString(R.string.storage_imported, library.importLinks(input, secret)))
                                    } else {
                                        library.importBackup(input, secret)
                                        restart()
                                    }
                                } finally {
                                    secret.fill(0.toChar())
                                }
                            }
                        } else {
                            secret.fill(0.toChar())
                        }
                    } else {
                        exportEncrypted.launch("Dino-backup.dinoback")
                    }
                }) { Text(stringResource(R.string.storage_continue)) }
            },
            dismissButton = {
                TextButton(onClick = {
                    password.clearText()
                    mode = null
                }) { Text(stringResource(R.string.panel_cancel)) }
            }
        )
        "clear" -> AlertDialog(
            onDismissRequest = { mode = null },
            title = { Text(stringResource(R.string.storage_clear)) },
            text = {
                LazyColumn {
                    item { Text(stringResource(R.string.storage_all_notice)) }
                    items(ClearRange.entries) { value ->
                        FilterChip(range == value, { range = value }, { Text(stringResource(value.title)) })
                    }
                    items(ClearCategory.entries) { category ->
                        Row(
                            Modifier.fillMaxWidth().clickable {
                                chosen = if (category in chosen) chosen - category else chosen + category
                            }
                        ) {
                            Checkbox(category in chosen, onCheckedChange = null, modifier = Modifier.padding(DinoMetrics.compact))
                            Text(stringResource(category.title), Modifier.padding(DinoMetrics.compact))
                        }
                    }
                }
            },
            confirmButton = { Button(enabled = chosen.isNotEmpty(), onClick = { mode = "confirm-clear" }) { Text(stringResource(R.string.storage_continue)) } },
            dismissButton = { TextButton(onClick = { mode = null }) { Text(stringResource(R.string.panel_cancel)) } }
        )
        "confirm-clear" -> ConfirmChange(
            R.string.storage_clear_confirm,
            R.string.storage_all_notice,
            { mode = null },
            R.string.storage_clear_confirm_button
        ) {
            val selection = chosen
            val period = range
            mode = null
            run {
                clear(selection, period)
                notify(strings.getString(R.string.storage_cleared))
            }
        }
        "reset" -> AlertDialog(
            onDismissRequest = { mode = null },
            title = { Text(stringResource(R.string.storage_reset_browser)) },
            text = { OutlinedTextField(phrase, { phrase = it }, singleLine = true, label = { Text(stringResource(R.string.storage_reset_hint)) }) },
            confirmButton = {
                Button(enabled = phrase == "RESET", onClick = {
                    mode = null
                    run {
                        reset()
                        restart()
                    }
                }) { Text(stringResource(R.string.panel_confirm)) }
            },
            dismissButton = { TextButton(onClick = { mode = null }) { Text(stringResource(R.string.panel_cancel)) } }
        )
    }
}

@Composable
internal fun SiteSettingsPanel(
    p: Preferences,
    modify: (String, (SitePreferences) -> SitePreferences) -> Unit,
    resetAll: () -> Unit,
    close: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf(false) }
    var clearHost by remember { mutableStateOf<String?>(null) }
    OverlaySurface(stringResource(R.string.extra_site_settings_manage_title), p, Detent.Full, {}, close) {
        val host = selected
        if (host == null) {
            OutlinedTextField(
                query,
                { query = it },
                singleLine = true,
                label = { Text(stringResource(R.string.storage_site_search)) },
                modifier = Modifier.padding(horizontal = DinoMetrics.gutter)
            )
            LazyColumn {
                val sites = p.sites.keys.filter { it.contains(query.trim(), true) }.sorted()
                if (sites.isEmpty()) item { SettingsHeading(stringResource(R.string.storage_none)) }
                items(sites) { item ->
                    ListItem(modifier = Modifier.clickable { selected = item }, trailingContent = { Text("›") }) { Text(item) }
                }
                if (p.sites.isNotEmpty()) item { ActionEntry(R.string.storage_reset_sites) { confirm = true } }
            }
        } else {
            val saved = p.sites[host] ?: SitePreferences()
            val shields = ShieldPolicy.resolve(p, saved)
            LazyColumn {
                item {
                    TextButton(onClick = { selected = null }) { Text(stringResource(R.string.panel_back)) }
                    SettingsHeading(host)
                    PreferenceToggle(R.string.panel_shields_site, shields.enabled, saved.shields != null, true) { value ->
                        modify(host) { it.copy(shields = value) }
                    }
                    PreferenceToggle(R.string.panel_desktop_site, saved.desktop ?: p.desktopByDefault, saved.desktop != null, true) { value ->
                        modify(host) { it.copy(desktop = value) }
                    }
                    PreferenceToggle(R.string.eq_enabled, saved.equalizer, saved.equalizer, p.soundEnabled) { value ->
                        modify(host) { it.copy(equalizer = value) }
                    }
                    val zoom = saved.zoom ?: p.defaultZoom
                    var percent by remember(host, zoom) { mutableStateOf(zoom.toFloat()) }
                    Text("Page zoom · ${percent.toInt()}%", Modifier.padding(horizontal = DinoMetrics.gutter))
                    GlassSlider(
                        value = percent,
                        change = { percent = it },
                        range = 50f..300f,
                        modifier = Modifier.padding(horizontal = DinoMetrics.gutter),
                        finish = { modify(host) { it.copy(zoom = percent.toInt()) } }
                    )
                    ActionEntry(R.string.storage_site_reset) { clearHost = host }
                }
            }
        }
    }
    if (confirm) {
        ConfirmChange(R.string.storage_reset_sites, null, { confirm = false }) {
            resetAll()
            confirm = false
        }
    }
    clearHost?.let { host ->
        ConfirmChange(R.string.storage_site_reset, null, { clearHost = null }) {
            modify(host) { SitePreferences() }
            selected = null
            clearHost = null
        }
    }
}

@Composable
private fun ActionEntry(label: Int, click: () -> Unit) {
    ListItem(modifier = Modifier.clickable(onClick = click), trailingContent = { Text("›") }) {
        Text(stringResource(label))
    }
}
