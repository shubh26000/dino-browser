package com.shubh26000.dinobrowser.browser

import android.app.DownloadManager
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.webkit.WebViewCompat
import com.shubh26000.dinobrowser.data.Bookmark
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.Visit
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
internal fun LibraryScreen(
    page: BrowserPage,
    data: BrowserData,
    downloads: List<Download>,
    open: (String) -> Unit,
    deleteBookmark: (Bookmark) -> Unit,
    deleteVisit: (Visit) -> Unit,
    deleteRange: (Long, Long) -> Unit,
    downloadAction: (Int, Long) -> Unit,
    modifier: Modifier
) {
    val context = LocalContext.current
    var query by remember(page) { mutableStateOf("") }
    var clearHistory by remember(page) { mutableStateOf(false) }
    val filteredBookmarks = data.bookmarks.filter { matches(query, it.title, it.url, it.folder) }.groupBy(Bookmark::folder)
    val filteredHistory = data.history.filter { matches(query, it.title, it.url) }.groupBy { day(it.timeMillis) }
    val filteredDownloads = downloads.filter { matches(query, it.title) }
    Column(modifier.fillMaxSize()) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            singleLine = true,
            label = { Text("Search " + page.title.lowercase()) },
            modifier = Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter, vertical = DinoMetrics.compact)
        )
        LazyColumn(Modifier.fillMaxSize()) {
            when (page) {
                BrowserPage.Bookmarks -> {
                    if (filteredBookmarks.isEmpty()) item { ListItem(headlineContent = { Text("No bookmarks found") }) }
                    filteredBookmarks.forEach { (folder, bookmarks) ->
                        item { Section(folder.ifBlank { "Bookmarks" }) }
                        items(bookmarks, key = { it.id }) { entry ->
                            LibraryRow(entry.title, entry.url, { open(entry.url) }, { deleteBookmark(entry) })
                        }
                    }
                }
                BrowserPage.History -> {
                    if (data.history.isNotEmpty()) {
                        item {
                            TextButton(onClick = { clearHistory = true }, modifier = Modifier.padding(horizontal = DinoMetrics.gutter)) {
                                Text("Clear history")
                            }
                        }
                    }
                    if (filteredHistory.isEmpty()) item { ListItem(headlineContent = { Text("No history found") }) }
                    filteredHistory.forEach { (date, visits) ->
                        item { Section(date) }
                        items(visits) { entry ->
                            LibraryRow(entry.title, entry.url, { open(entry.url) }, { deleteVisit(entry) })
                        }
                    }
                }
                BrowserPage.Downloads -> {
                    if (filteredDownloads.isEmpty()) item { ListItem(headlineContent = { Text("No downloads found") }) }
                    items(filteredDownloads, key = { it.id }) { entry ->
                        ListItem(
                            headlineContent = { Text(entry.title) },
                            supportingContent = { Text(downloadStatus(entry)) },
                            trailingContent = {
                                Row {
                                    if (entry.status == DownloadManager.STATUS_SUCCESSFUL) {
                                        TextButton(onClick = { downloadAction(0, entry.id) }) { Text("Open") }
                                        TextButton(onClick = { downloadAction(1, entry.id) }) { Text("Share") }
                                    }
                                    DinoIconButton(Glyph.Close, "Remove download") { downloadAction(2, entry.id) }
                                }
                            }
                        )
                    }
                }
                BrowserPage.About -> if (matches(query, "Dino", "Android", "WebView")) {
                    item {
                        ListItem(
                            headlineContent = { Text("Dino Browser for Android") },
                            supportingContent = {
                                val version = remember { context.packageManager.getPackageInfo(context.packageName, 0).versionName.orEmpty() }
                                val web = remember { WebViewCompat.getCurrentWebViewPackage(context)?.versionName.orEmpty() }
                                Column {
                                    Text(stringResource(R.string.panel_version, version, android.os.Build.VERSION.RELEASE))
                                    Text(stringResource(R.string.panel_webview_version, web))
                                }
                            }
                        )
                    }
                }
                else -> Unit
            }
        }
    }
    if (clearHistory) {
        AlertDialog(
            onDismissRequest = { clearHistory = false },
            title = { Text("Clear browsing history") },
            text = { Text("Choose a range to delete from this device.") },
            confirmButton = {
                Column {
                    TextButton(onClick = {
                        val now = System.currentTimeMillis()
                        deleteRange(now - 3_600_000, now)
                        clearHistory = false
                    }) { Text("Last hour") }
                    TextButton(onClick = {
                        deleteRange(0, Long.MAX_VALUE)
                        clearHistory = false
                    }) { Text("All time") }
                }
            },
            dismissButton = { TextButton(onClick = { clearHistory = false }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun Section(label: String) {
    Text(
        label,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(horizontal = DinoMetrics.gutter, vertical = DinoMetrics.compact)
    )
}

@Composable
private fun LibraryRow(title: String, url: String, open: () -> Unit, delete: () -> Unit) {
    ListItem(
        headlineContent = { Text(title.ifBlank { url }) },
        supportingContent = { Text(url, maxLines = 2) },
        trailingContent = { DinoIconButton(Glyph.Close, "Remove " + title.ifBlank { url }, onClick = delete) },
        modifier = Modifier.clickable(onClick = open)
    )
    HorizontalDivider()
}

private fun matches(query: String, vararg fields: String): Boolean = fields.any { it.contains(query.trim(), ignoreCase = true) }

private fun day(timeMillis: Long): String = Instant.ofEpochMilli(timeMillis).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))

private fun downloadStatus(entry: Download) = when (entry.status) {
    DownloadManager.STATUS_SUCCESSFUL -> "Finished"
    DownloadManager.STATUS_FAILED -> "Failed"
    DownloadManager.STATUS_PAUSED -> "Waiting"
    else -> if (entry.total > 0) "${entry.bytes * 100 / entry.total}%" else "Downloading"
}
