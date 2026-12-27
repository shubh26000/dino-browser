package com.shubh26000.dinobrowser.browser

import android.content.Context
import android.text.format.Formatter
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.FileTransfer
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.isWebAddress
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request

private fun Context.transferFile(id: String) = File(noBackupFilesDir, "transfer-$id")

private class Worker {
    val stopped = CompletableDeferred<Unit>()

    @Volatile var paused = false

    @Volatile var call: Call? = null

    fun pause() {
        paused = true
        call?.cancel()
    }
}

internal data class TransferProgress(val bytes: Long, val error: Boolean = false)

internal object ManagedDownloads {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val client = OkHttpClient.Builder().followSslRedirects(false).build()
    private val running = ConcurrentHashMap<String, Worker>()
    val progress = MutableStateFlow<Map<String, TransferProgress>>(emptyMap())

    suspend fun enqueue(context: Context, library: BrowserRepository, url: String, title: String) {
        require(isWebAddress(url) && url.length <= 8192) { "Choose a web download." }
        val row = FileTransfer(UUID.randomUUID().toString(), url, title)
        library.changeTransfers { listOf(row) + it }
        resume(context, library, row.id)
    }

    fun pause(id: String) = running[id]?.pause()

    fun resume(context: Context, library: BrowserRepository, id: String) {
        val file = context.applicationContext.transferFile(id)
        val worker = Worker()
        if (running.putIfAbsent(id, worker) != null) return
        scope.launch {
            var failed = false
            try {
                val data = (library.state.value as? LibraryState.Ready)?.data ?: return@launch
                val row = data.transfers.firstOrNull { it.id == id && !it.complete } ?: return@launch
                progress.update { it + (id to TransferProgress(file.length())) }
                download(worker, file, row, library)
            } catch (error: Exception) {
                failed = !worker.paused
            } finally {
                progress.update { if (failed) it + (id to TransferProgress(file.length(), true)) else it - id }
                running.remove(id, worker)
                worker.stopped.complete(Unit)
            }
        }
    }

    suspend fun remove(context: Context, library: BrowserRepository, ids: Set<String>) {
        library.changeTransfers { rows -> rows.filterNot { it.id in ids } }
        discard(context, ids)
    }

    suspend fun discard(context: Context, ids: Set<String>) = withContext(Dispatchers.IO) {
        for (id in ids) {
            running[id]?.let {
                it.pause()
                it.stopped.await()
            }
            context.transferFile(id).delete()
        }
        progress.update { it - ids }
    }

    private suspend fun save(library: BrowserRepository, row: FileTransfer) {
        library.changeTransfers { rows ->
            check(rows.any { it.id == row.id })
            rows.map { if (it.id == row.id) row else it }
        }
    }

    // Never join bytes across representations. Servers without a strong ETag restart at zero.
    private suspend fun download(worker: Worker, file: File, row: FileTransfer, library: BrowserRepository) {
        val offset = if (row.validator.isNotEmpty()) file.length() else 0L
        val request = Request.Builder().url(row.url).header("Accept-Encoding", "identity")
        if (offset > 0) request.header("Range", "bytes=$offset-").header("If-Range", row.validator)
        val call = client.newCall(request.build())
        worker.call = call
        if (worker.paused) return
        call.execute().use { response ->
            val body = requireNotNull(response.body)
            val tag = response.header("ETag").orEmpty().takeIf {
                it.length in 2..512 && it.first() == '"' && it.last() == '"'
            }.orEmpty()
            val append = response.code == 206 && offset > 0
            val size = body.contentLength()
            val total = if (append) {
                val range = response.header("Content-Range").orEmpty()
                val length = range.substringAfterLast('/').toLongOrNull() ?: -1L
                if (length <= offset ||
                    tag != row.validator ||
                    range != "bytes $offset-" + (length - 1) + "/$length" ||
                    (size >= 0 && size != length - offset) ||
                    (row.total >= 0 && length != row.total)
                ) {
                    save(library, row.copy(validator = ""))
                    error("Server changed this download")
                }
                length
            } else {
                if (response.code == 416) save(library, row.copy(validator = ""))
                check(response.code == 200)
                size
            }
            if (worker.paused) return
            val current = row.copy(validator = tag, total = total)
            var bytes = if (append) offset else 0L
            FileOutputStream(file, append).use { output ->
                save(library, current)
                val input = body.byteStream()
                val buffer = ByteArray(65536)
                var lastUpdate = 0L
                while (!worker.paused) {
                    val count = input.read(buffer)
                    if (count == -1) break
                    output.write(buffer, 0, count)
                    bytes += count
                    val now = System.nanoTime()
                    if (now - lastUpdate > 180_000_000L) {
                        lastUpdate = now
                        progress.update { it + (row.id to TransferProgress(bytes)) }
                    }
                }
                output.fd.sync()
            }
            if (worker.paused) return
            check(total < 0 || bytes == total)
            save(library, current.copy(total = bytes, complete = true))
        }
    }
}

@Composable
internal fun ManagedDownloadRow(row: FileTransfer, library: BrowserRepository) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val active by ManagedDownloads.progress.collectAsState()
    val state = active[row.id]
    val file = remember(row.id) { context.transferFile(row.id) }
    val stored by produceState(0L, row.id, state == null) {
        value = withContext(Dispatchers.IO) { file.length() }
    }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    fun perform(success: String, action: suspend () -> Unit) {
        busy = true
        scope.launch {
            try {
                action()
                message = success
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (_: Exception) {
                message = "Couldn’t finish. Please try again."
            } finally {
                busy = false
            }
        }
    }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        if (uri != null) {
            perform("Copy saved") {
                withContext(Dispatchers.IO) {
                    check(file.exists() && file.length() == row.total && uri.scheme == "content")
                    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { output ->
                        file.inputStream().use { input -> check(input.copyTo(output) == row.total) }
                    }
                }
            }
        }
    }
    val running = state != null && !state.error
    val bytes = if (row.complete) row.total else state?.bytes ?: stored
    val label = when {
        row.complete -> "Ready to save"
        running -> "Downloading"
        state?.error == true -> "Interrupted"
        else -> "Paused"
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text(row.title)
        Text(label + " · " + Formatter.formatFileSize(context, bytes))
        if (!row.complete && row.total > 0) LinearProgressIndicator(progress = { bytes.toFloat() / row.total }, modifier = Modifier.fillMaxWidth())
        if (!running && !row.complete && bytes > 0 && row.validator.isEmpty()) Text("This server requires a fresh download.")
        if (message.isNotBlank()) Text(message)
        Row {
            when {
                row.complete -> TextButton(enabled = !busy, onClick = { export.launch(row.title) }) { Text("Save as…") }
                running -> TextButton(onClick = { ManagedDownloads.pause(row.id) }) { Text("Pause") }
                else -> TextButton(onClick = { ManagedDownloads.resume(context, library, row.id) }) {
                    Text(if (state?.error == true) "Retry" else "Resume")
                }
            }
            TextButton(enabled = !busy, onClick = { perform("") { ManagedDownloads.remove(context, library, setOf(row.id)) } }) { Text("Remove") }
        }
    }
}
