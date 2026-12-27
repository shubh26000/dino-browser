package com.shubh26000.dinobrowser.browser

import android.webkit.WebView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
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
import androidx.compose.ui.unit.dp
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SiteExtension
import com.shubh26000.dinobrowser.ui.DinoMetrics
import java.io.InputStream
import java.util.zip.ZipInputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONObject

private fun exactOrigin(origin: String): Boolean {
    val host = origin.toHttpUrlOrNull()?.host ?: return false
    return origin == "https://$host" && '.' in host && host.all { it in 'a'..'z' || it in "0123456789.-" }
}

internal fun parseExtension(input: InputStream): SiteExtension {
    val files = mutableMapOf<String, ByteArray>()
    ZipInputStream(readAtMost(input, 1024 * 1024).inputStream()).use { zip ->
        var left = 512 * 1024
        var count = 0
        while (true) {
            val entry = zip.nextEntry ?: break
            require(++count <= 64 && entry.name.length <= 160 && !entry.name.startsWith('/') && ".." !in entry.name.split('/'))
            val bytes = readAtMost(zip, left)
            left -= bytes.size
            if (!entry.isDirectory) require(files.put(entry.name, bytes) == null)
        }
    }
    val manifest = JSONObject(requireNotNull(files["manifest.json"]) { "Put manifest.json at the root of the ZIP." }.decodeToString())
    require(manifest.optInt("manifest_version") == 3) { "Dino supports Manifest V3 site extensions." }
    require(manifest.keys().asSequence().all { it in setOf("name", "version", "manifest_version", "description", "icons", "content_scripts", "author") }) {
        "This extension needs unsupported features."
    }
    val name = manifest.getString("name").trim()
    require(name.length in 1..64 && name.none { it.isISOControl() || Character.getType(it) == Character.FORMAT.toInt() })
    val entries = manifest.getJSONArray("content_scripts")
    require(entries.length() == 1) { "Use one content script group per ZIP." }
    val entry = entries.getJSONObject(0)
    require(entry.keys().asSequence().all { it in setOf("matches", "css", "js", "run_at", "world") })
    require(entry.optString("run_at", "document_idle") == "document_idle")
    val matches = entry.getJSONArray("matches")
    val match = matches.getString(0)
    val origin = match.removeSuffix("/*")
    require(matches.length() == 1 && match.endsWith("/*") && exactOrigin(origin)) { "Use one exact HTTPS site such as https://example.org/*." }
    fun source(kind: String): String {
        val names = entry.optJSONArray(kind) ?: return ""
        val result = StringBuilder()
        require(names.length() <= 16)
        repeat(names.length()) {
            val path = names.getString(it)
            require(path.endsWith(".$kind"))
            result.append(requireNotNull(files[path]) { "A listed file is missing." }.decodeToString()).append('\n')
            require(result.length <= 65536) { "Keep scripts and styles under 64 KiB each." }
        }
        return result.toString()
    }
    val css = source("css")
    val script = source("js")
    require(css.isNotBlank() || script.isNotBlank())
    require(script.isBlank() || entry.optString("world") == "MAIN") { "Only explicit MAIN-world JavaScript is supported." }
    return SiteExtension(name, origin, css, script)
}

internal fun installExtension(web: WebView, item: SiteExtension): ScriptHandler? {
    if (!item.enabled || !exactOrigin(item.origin) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return null
    val program = """
        (() => {
          if (window !== window.top || location.origin !== ${JSONObject.quote(item.origin)}) return;
          document.addEventListener('DOMContentLoaded', () => {
            const css = ${JSONObject.quote(item.css)};
            if (css) {
              const style = document.createElement('style');
              style.textContent = css;
              document.head?.appendChild(style);
            }
            ${item.script}
          }, {once:true});
        })();
    """.trimIndent()
    return WebViewCompat.addDocumentStartJavaScript(web, program, setOf(item.origin))
}

@Composable
internal fun ExtensionsPanel(prefs: Preferences, change: ((Preferences) -> Preferences) -> Unit, close: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<SiteExtension?>(null) }
    var error by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                busy = true
                error = ""
                try {
                    pending = withContext(Dispatchers.IO) {
                        require(uri.scheme == "content")
                        requireNotNull(context.contentResolver.openInputStream(uri)).use(::parseExtension)
                    }
                } catch (cancel: CancellationException) {
                    throw cancel
                } catch (problem: Exception) {
                    error = problem.message ?: "Could not load this ZIP."
                } finally {
                    busy = false
                }
            }
        }
    }
    OverlaySurface("Site extensions", prefs, Detent.Full, {}, close) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(DinoMetrics.gutter)) {
            Text("Local Manifest V3 ZIPs with CSS or MAIN-world JavaScript for one HTTPS site. Extensions are off in private tabs. Reload open pages after changes.")
            val supported = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
            if (!supported) Text("Update Android System WebView to use extensions.")
            Button({ picker.launch(arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream")) }, enabled = !busy && supported && prefs.extensions.size < 8) {
                Text(if (busy) "Reading…" else "Import extension ZIP")
            }
            if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
            prefs.extensions.forEach { item ->
                Row(Modifier.padding(top = 16.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(item.name, style = MaterialTheme.typography.titleMedium)
                        Text(item.origin)
                    }
                    Switch(item.enabled, { on -> change { p -> p.copy(extensions = p.extensions.map { if (it == item) it.copy(enabled = on) else it }) } })
                }
                TextButton({ change { it.copy(extensions = it.extensions - item) } }) { Text("Remove") }
            }
        }
    }
    pending?.let { item ->
        AlertDialog(
            onDismissRequest = { pending = null },
            title = { Text("Install " + item.name + "?") },
            text = {
                Column {
                    Text(item.origin, style = MaterialTheme.typography.titleMedium)
                    Text(
                        if (item.script.isBlank()) {
                            "This extension can change how pages look and load external resources."
                        } else {
                            "This script can read and change page data, including form entries, and send it to other sites. Only install code you trust."
                        }
                    )
                }
            },
            confirmButton = {
                TextButton({
                    change { p -> p.copy(extensions = (p.extensions.filterNot { it.origin == item.origin && it.name == item.name } + item).take(8)) }
                    pending = null
                }) { Text("Allow and install") }
            },
            dismissButton = { TextButton({ pending = null }) { Text("Cancel") } }
        )
    }
}
