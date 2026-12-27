package com.shubh26000.dinobrowser.browser

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.isWebAddress
import com.shubh26000.dinobrowser.ui.DinoMetrics
import java.io.InputStream
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

internal fun parseHosts(stream: InputStream): Set<String> {
    val bytes = readAtMost(stream, 1024 * 1024)
    val label = Regex("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
    return bytes.toString(Charsets.UTF_8).lineSequence()
        .map { it.substringBefore('#').trim().lowercase(Locale.ROOT) }
        .filter(String::isNotEmpty)
        .flatMap { row ->
            val fields = row.split(Regex("\\s+"))
            when (fields.first()) {
                "0.0.0.0", "127.0.0.1", "::" -> fields.drop(1).asSequence()
                else -> if (fields.size == 1) fields.asSequence() else emptySequence()
            }
        }
        .map { it.removeSuffix(".") }
        .filter { host ->
            host.length <= 253 &&
                '.' in host &&
                host.any(Char::isLetter) &&
                host.split('.').all(label::matches) &&
                host != "localhost" &&
                !host.endsWith(".localhost")
        }.distinct().take(5000).toSet()
}

internal fun readAtMost(stream: InputStream, limit: Int): ByteArray {
    val output = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(8192)
    while (true) {
        val size = stream.read(buffer)
        if (size < 0) break
        require(output.size() + size <= limit) { "This file is too large." }
        output.write(buffer, 0, size)
    }
    return output.toByteArray()
}

private val filterClient = OkHttpClient.Builder().followRedirects(false)
    .callTimeout(25, TimeUnit.SECONDS).build()

@Composable
internal fun FilterPanel(
    prefs: Preferences,
    update: ((Preferences) -> Preferences) -> Unit,
    close: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var address by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    fun load(reader: () -> ImportedRules) {
        busy = true
        scope.launch {
            try {
                val list = withContext(Dispatchers.IO) { reader() }
                require(list.hosts.isNotEmpty() || list.rules.isNotEmpty()) { "No supported rules found." }
                update { it.copy(customHosts = list.hosts, networkFilters = list.rules) }
                message = "Imported supported rules. Reload pages to apply."
            } catch (canceled: CancellationException) {
                throw canceled
            } catch (error: Exception) {
                message = error.message ?: "Could not load the filter list."
            } finally {
                busy = false
            }
        }
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) load { context.contentResolver.openInputStream(uri)?.use(::readFilterList) ?: error("Could not open this file.") }
    }
    OverlaySurface("Filter lists", prefs, Detent.Full, {}, close) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(DinoMetrics.gutter)) {
            Text("Add hostnames, hosts files or Adblock rules such as ||ads.example.org^ and @@||ads.example.org/allowed/. Exceptions affect your custom list only. Unsupported rules are skipped.")
            Text(prefs.customHosts.size.toString() + " domains · " + prefs.networkFilters.size + " network rules")
            Button(enabled = !busy, onClick = { picker.launch(arrayOf("text/plain", "application/octet-stream")) }) { Text("Import filter list") }
            OutlinedTextField(address, { address = it.take(2048) }, modifier = Modifier.fillMaxWidth(), label = { Text("HTTPS list URL") }, singleLine = true)
            Text("Fetching sends a request to the list provider. Dino replaces the active custom list only after a successful import.")
            Button(enabled = !busy && isWebAddress(address.trim()) && address.trim().toHttpUrlOrNull()?.isHttps == true, onClick = {
                val url = address.trim()
                load {
                    filterClient.newCall(Request.Builder().url(url).build()).execute().use { response ->
                        require(response.isSuccessful) { "List request returned HTTP ${response.code}." }
                        requireNotNull(response.body) { "The list response was empty." }.byteStream().use(::readFilterList)
                    }
                }
            }) { Text("Fetch and replace list") }
            TextButton(enabled = (prefs.customHosts.isNotEmpty() || prefs.networkFilters.isNotEmpty()) && !busy, onClick = { confirm = true }) { Text("Remove custom list") }
            if (busy) {
                Text("Reading filters…")
            } else if (message.isNotBlank()) {
                Text(message)
            }
        }
    }
    if (confirm) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Remove the custom filter list?") },
            confirmButton = {
                Button(onClick = {
                    update { it.copy(customHosts = emptySet(), networkFilters = emptyList()) }
                    confirm = false
                }) { Text("Remove") }
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } }
        )
    }
}

@Composable
internal fun DiagnosticsPanel(prefs: Preferences, live: String, console: List<String>, close: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var outcome by remember { mutableStateOf("") }
    val report = "Dino diagnostics\nAndroid ${android.os.Build.VERSION.RELEASE}\nWebView ${WebStartup.providerVersion(context)}\n$live"
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/plain")) { uri ->
        if (uri != null) {
            scope.launch {
                outcome = runCatching {
                    withContext(Dispatchers.IO) {
                        context.contentResolver.openOutputStream(uri, "wt")?.bufferedWriter()?.use { it.write(report) }
                            ?: error("Could not save the diagnostics file.")
                    }
                }.fold({ "Diagnostics saved" }, { it.message.orEmpty() })
            }
        }
    }
    OverlaySurface("Diagnostics", prefs, Detent.Half, {}, close) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(DinoMetrics.gutter)) {
            Text(report)
            Text("This report includes no page addresses, cookies, or history.")
            Button(onClick = { export.launch("Dino-diagnostics.txt") }) { Text("Save diagnostics") }
            if (outcome.isNotEmpty()) Text(outcome)
            if (prefs.recordConsole) {
                SettingsHeading("Page console")
                if (console.isEmpty()) Text("No messages on this page")
                console.forEach { Text(it) }
            }
        }
    }
}
