package com.shubh26000.dinobrowser.data

import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract as Docs
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.text.Html
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.security.KeyStore
import java.util.UUID
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

sealed interface LibraryState {
    data object Loading : LibraryState
    data object Unavailable : LibraryState
    data class Ready(val data: BrowserData) : LibraryState
}

class BrowserRepository(private val context: Context) {
    private val file = LibraryFile(File(context.noBackupFilesDir, "browser-data.enc"), ::libraryKey)
    private val mutex = Mutex()
    private val library = MutableStateFlow<LibraryState>(LibraryState.Loading)
    val state = library.asStateFlow()

    suspend fun open() = withContext(Dispatchers.IO) {
        mutex.withLock {
            if (library.value !is LibraryState.Ready) {
                library.value = try {
                    LibraryState.Ready(file.read())
                } catch (_: Exception) {
                    LibraryState.Unavailable
                }
            }
        }
    }

    suspend fun saveNotebook(notes: String, tasks: List<StartTask>) = update(retainPrevious = false) {
        it.copy(notes = notes.take(8000), tasks = tasks.take(50))
    }

    suspend fun changeTransfers(change: (List<FileTransfer>) -> List<FileTransfer>) = update(retainPrevious = false) {
        val next = change(it.transfers)
        require(next.size <= 100) { "Remove a download before starting another." }
        it.copy(transfers = next)
    }

    suspend fun changePreferences(change: (Preferences) -> Preferences) = update { it.copy(preferences = change(it.preferences)) }

    suspend fun changeShortcuts(change: (List<Shortcut>) -> List<Shortcut>) = update { before ->
        before.copy(shortcuts = change(before.shortcuts ?: defaultShortcuts).filter { isWebAddress(it.url) }.take(MAX_SHORTCUTS))
    }

    suspend fun restoreShortcuts() = update { it.copy(shortcuts = null) }

    suspend fun storageEstimate(): Map<String, Long> = withContext(Dispatchers.IO) {
        val data = (library.value as? LibraryState.Ready)?.data ?: return@withContext emptyMap()
        fun bytes(value: BrowserData) = BrowserDataCodec.encode(value).size.toLong()
        val total = bytes(data)
        mapOf(
            "Browsing history" to total - bytes(data.copy(history = emptyList())),
            "Bookmarks" to total - bytes(data.copy(bookmarks = emptyList())),
            "Site settings" to total - bytes(data.copy(preferences = data.preferences.copy(sites = emptyMap()))),
            "Library and recovery copy" to listOf("browser-data.enc", "browser-data.enc.bak").sumOf { File(context.noBackupFilesDir, it).length() }
        )
    }

    suspend fun exportBackup(target: Uri, password: CharArray) = withContext(Dispatchers.IO) {
        val snapshot = (library.value as? LibraryState.Ready)?.data ?: error("The library is unavailable.")
        val portable = snapshot.copy(
            transfers = emptyList(),
            preferences = snapshot.preferences.copy(
                extensions = emptyList(),
                photoRevision = "",
                wallpaper = snapshot.preferences.wallpaper.takeUnless { it == StartWallpaper.Custom } ?: defaultStartWallpaper,
                menuActionCounts = emptyMap()
            )
        )
        val encrypted = PortableBackup.encrypt(BrowserDataCodec.encode(portable), password)
        context.contentResolver.openOutputStream(target, "wt")?.use { it.write(encrypted) } ?: error("Could not save backup.")
    }

    suspend fun importBackup(source: Uri, password: CharArray) {
        val restored = withContext(Dispatchers.IO) {
            val bytes = readDocument(source, PortableBackup.MAX_BYTES)
            val decoded = try {
                PortableBackup.decrypt(bytes, password)
            } catch (_: Exception) {
                error("Incorrect passphrase or damaged backup.")
            }
            try {
                BrowserDataCodec.decode(decoded)
            } finally {
                decoded.fill(0)
            }
        }
        update(retainPrevious = false) { current ->
            restored.copy(
                transfers = current.transfers,
                preferences = restored.preferences.copy(
                    extensions = current.preferences.extensions,
                    photoRevision = current.preferences.photoRevision,
                    wallpaper = restored.preferences.wallpaper.takeUnless { it == StartWallpaper.Custom } ?: defaultStartWallpaper,
                    menuActionCounts = current.preferences.menuActionCounts
                )
            )
        }
    }

    suspend fun exportBookmarks(target: Uri) = withContext(Dispatchers.IO) {
        val all = (library.value as? LibraryState.Ready)?.data?.bookmarks ?: error("The library is unavailable.")
        // Check the escaped UTF-8 size before opening (and truncating) the destination.
        val chunks = mutableListOf<ByteArray>()
        var total = 0
        fun line(text: String) {
            val bytes = text.toByteArray()
            total += bytes.size
            require(total <= MAX_HTML_BYTES) { "HTML export exceeds 16 MiB. Use an encrypted bookmark file instead." }
            chunks.add(bytes)
        }
        line("<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n<TITLE>Dino bookmarks</TITLE>\n<DL><p>\n")
        for ((folder, items) in all.groupBy(Bookmark::folder)) {
            if (folder.isNotEmpty()) line("<DT><H3>" + Html.escapeHtml(folder) + "</H3>\n<DL><p>\n")
            for (bookmark in items) {
                val url = Html.escapeHtml(bookmark.url).replace("\"", "&quot;").replace("'", "&#39;")
                line("<DT><A HREF=\"$url\">" + Html.escapeHtml(bookmark.title) + "</A>\n")
            }
            if (folder.isNotEmpty()) line("</DL><p>\n")
        }
        line("</DL><p>\n")
        context.contentResolver.openOutputStream(target, "wt")?.buffered()?.use { out -> chunks.forEach(out::write) } ?: error("Could not save bookmarks.")
    }

    suspend fun importBookmarks(source: Uri): Int {
        val parsed = withContext(Dispatchers.IO) {
            val text = readDocument(source, MAX_HTML_BYTES).toString(Charsets.UTF_8)
            val folders = mutableListOf<String>()
            var pending = ""
            fun decode(value: String) = Html.fromHtml(value, Html.FROM_HTML_MODE_COMPACT).toString().trim()
            BOOKMARK_LINK.findAll(text).mapNotNull { entry ->
                val values = entry.groupValues
                when {
                    entry.value.startsWith("<h3", true) -> pending = decode(values[4]).take(160)
                    entry.value.startsWith("<dl", true) -> {
                        folders.add(pending)
                        pending = ""
                    }
                    entry.value.startsWith("</dl", true) -> folders.removeLastOrNull()
                    else -> {
                        val url = decode(values[2])
                        if (isWebAddress(url)) {
                            return@mapNotNull Bookmark(
                                UUID.randomUUID().toString(),
                                url,
                                decode(values[3]).ifBlank { url }.take(512),
                                folders.lastOrNull().orEmpty()
                            )
                        }
                    }
                }
                null
            }.distinctBy(Bookmark::url).take(MAX_BOOKMARKS + 1).toList()
        }
        return mergeBookmarks(parsed)
    }

    suspend fun exportLinks(target: Uri, password: CharArray) = withContext(Dispatchers.IO) {
        val entries = (library.value as? LibraryState.Ready)?.data?.bookmarks ?: error("Library unavailable")
        writeLinks(target, password, entries)
    }

    private fun writeLinks(target: Uri, password: CharArray, entries: List<Bookmark>) {
        require(entries.size <= 2000) { "Transfer supports up to 2000 bookmarks." }
        val array = org.json.JSONArray()
        for (entry in entries) {
            array.put(org.json.JSONObject().put("url", entry.url).put("title", entry.title))
        }
        val plain = array.toString().toByteArray()
        val encrypted = try {
            PortableBackup.encrypt(plain, password, bookmarksOnly = true)
        } finally {
            plain.fill(0)
        }
        context.contentResolver.openOutputStream(target, "wt")?.use { it.write(encrypted) } ?: error("Could not save file.")
    }

    suspend fun importLinks(source: Uri, password: CharArray): Int = mergeBookmarks(withContext(Dispatchers.IO) { readLinks(source, password) })

    private fun readLinks(source: Uri, password: CharArray): List<Bookmark> {
        val bytes = readDocument(source, PortableBackup.MAX_BYTES)
        val plain = try {
            PortableBackup.decrypt(bytes, password, bookmarksOnly = true)
        } catch (_: Exception) {
            error("Check the passphrase and choose a Dino bookmarks file.")
        }
        try {
            val array = org.json.JSONArray(plain.toString(Charsets.UTF_8))
            require(array.length() <= 2000)
            return List(array.length()) { index ->
                val item = array.getJSONObject(index)
                val url = item.getString("url")
                require(isWebAddress(url)) { "Unsupported bookmark address." }
                Bookmark(UUID.randomUUID().toString(), url, item.getString("title").take(512))
            }
        } finally {
            plain.fill(0)
        }
    }

    private val syncState = MutableStateFlow("Off")
    val syncStatus = syncState.asStateFlow()

    @Volatile private var sync: FolderSession? = null

    fun startSync(folder: Uri, password: CharArray) {
        stopSync()
        sync = FolderSession(folder, password.copyOf())
        syncState.value = "Connecting"
    }

    fun stopSync() {
        sync?.password?.fill(0.toChar())
        sync = null
        syncState.value = "Off"
    }

    suspend fun runSync() {
        syncState.collect { status ->
            if (status == "Off" || sync == null) return@collect
            while (true) {
                val session = sync ?: break
                try {
                    withContext(Dispatchers.IO) { session.poll() }
                    if (sync === session) syncState.value = "Active"
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (_: Exception) {
                    if (sync === session) {
                        stopSync()
                        syncState.value = "Stopped. Check folder, passphrase and bookmark limits."
                    }
                }
                if (sync === session) kotlinx.coroutines.delay(30_000)
            }
        }
    }

    private inner class FolderSession(val tree: Uri, val password: CharArray) {
        private val seen = mutableSetOf<String>()
        private val known = mutableSetOf<String>()
        private val pattern = Regex("Dino-[a-f0-9-]{36}[.]dinolinks")
        private val resolver = context.contentResolver

        suspend fun poll() {
            val parent = Docs.getTreeDocumentId(tree)
            val children = Docs.buildChildDocumentsUriUsingTree(tree, parent)
            val columns = arrayOf(Docs.Document.COLUMN_DISPLAY_NAME, Docs.Document.COLUMN_DOCUMENT_ID)
            val files = mutableMapOf<String, Uri>()
            resolver.query(children, columns, null, null, null)?.use { rows ->
                while (rows.moveToNext()) {
                    val name = rows.getString(0) ?: continue
                    if (pattern.matches(name)) {
                        files[name] = Docs.buildDocumentUriUsingTree(tree, rows.getString(1))
                        check(files.size <= 128)
                    }
                }
                check(!rows.extras.getBoolean(Docs.EXTRA_LOADING))
            } ?: error("Folder unavailable")
            val incoming = linkedMapOf<String, Bookmark>()
            for ((name, uri) in files) {
                if (name in seen) continue
                if (sync !== this) return
                for (entry in readLinks(uri, password)) {
                    if (entry.url !in known) incoming[entry.url] = entry
                    check(incoming.size <= MAX_BOOKMARKS)
                }
                seen.add(name)
            }
            currentCoroutineContext().ensureActive()
            if (sync !== this) return
            mergeBookmarks(incoming.values.toList())
            known.addAll(incoming.keys)
            val bookmarks = (library.value as? LibraryState.Ready)?.data?.bookmarks ?: error("Library unavailable")
            val additions = bookmarks.filterNot { it.url in known }
            if (additions.isEmpty() || sync !== this) return
            check(files.size < 128)
            val name = "Dino-${UUID.randomUUID()}.dinolinks"
            val temp = Docs.createDocument(
                resolver,
                Docs.buildDocumentUriUsingTree(tree, parent),
                "application/octet-stream",
                "$name.partial"
            ) ?: error("Cannot write")
            writeLinks(temp, password, additions)
            currentCoroutineContext().ensureActive()
            if (sync !== this) return
            checkNotNull(Docs.renameDocument(resolver, temp, name))
            seen.add(name)
            additions.mapTo(known) { it.url }
        }
    }

    private suspend fun mergeBookmarks(parsed: List<Bookmark>): Int {
        if (parsed.isEmpty()) return 0
        var added = 0
        update { before ->
            val merged = (before.bookmarks + parsed).distinctBy(Bookmark::url)
            check(merged.size <= MAX_BOOKMARKS) { "Import exceeds the $MAX_BOOKMARKS bookmark limit. No changes made." }
            added = merged.size - before.bookmarks.size
            before.copy(bookmarks = merged)
        }
        return added.coerceAtLeast(0)
    }

    suspend fun resetLibrary() = update(retainPrevious = false) { BrowserData() }

    suspend fun stageUpdateSession(versionCode: Long, session: SavedSession) = update {
        it.copy(pendingUpdate = PendingUpdateSession(versionCode, session))
    }

    suspend fun takeUpdateSession(installedCode: Long): SavedSession? {
        if (library.value !is LibraryState.Ready) return null
        var result: SavedSession? = null
        update(retainPrevious = false) { current ->
            val pending = current.pendingUpdate
            // A restart on the old build means the handoff did not complete.
            result = pending?.takeIf { it.versionCode == installedCode }?.session
            current.copy(pendingUpdate = null)
        }
        return result
    }

    suspend fun clearSiteOverrides() = update(retainPrevious = false) {
        it.copy(preferences = it.preferences.copy(sites = emptyMap()))
    }

    suspend fun clearSoundCurves() = update(retainPrevious = false) {
        it.copy(
            preferences = it.preferences.copy(
                sites = it.preferences.sites.mapValues { (_, site) ->
                    site.copy(equalizer = false, bands = List(10) { 0 })
                }.filterValues { site -> site != SitePreferences() }
            )
        )
    }

    private fun readDocument(source: Uri, max: Int): ByteArray = context.contentResolver.openInputStream(source)?.use { input -> input.bounded(max) } ?: error("Could not open the selected document.")

    private fun InputStream.bounded(max: Int): ByteArray {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        var size = 0
        while (true) {
            val read = read(buffer)
            if (read < 0) break
            size += read
            require(size <= max) { "The selected file is too large." }
            output.write(buffer, 0, read)
        }
        return output.toByteArray()
    }

    private companion object {
        const val MAX_HTML_BYTES = 16 * 1024 * 1024

        // Allow escaped entities here. Validate the decoded address with isWebAddress.
        val BOOKMARK_LINK = Regex(
            """<a\b[^>]*?\bhref\s*=\s*(["'])([^"'<>]{1,${MAX_URL_LENGTH * 10}})\1[^>]*>(.{0,8192}?)</a\s*>|<h3\b[^>]*>(.{0,2048}?)</h3\s*>|</?dl\b[^>]*>""",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
        )
    }

    suspend fun addVisit(url: String, title: String) {
        if (!isWebAddress(url)) return
        val savedTitle = title.take(512)
        update {
            if (it.history.firstOrNull()?.let { last -> last.url == url && last.title == savedTitle } == true) return@update it
            val date = System.currentTimeMillis()
            it.copy(history = (listOf(Visit(url, savedTitle, date)) + it.history).take(MAX_VISITS))
        }
    }

    suspend fun toggleBookmark(url: String, title: String, folder: String = "") {
        if (!isWebAddress(url)) return
        update { all ->
            val existing = all.bookmarks.any { it.url == url }
            val next = if (existing) {
                all.bookmarks.filterNot { it.url == url }
            } else {
                check(all.bookmarks.size < MAX_BOOKMARKS) { "Bookmark limit reached ($MAX_BOOKMARKS). Remove a bookmark first." }
                all.bookmarks + Bookmark(UUID.randomUUID().toString(), url, title.take(512), folder.trim().take(160))
            }
            all.copy(bookmarks = next)
        }
    }

    suspend fun deleteBookmark(id: String) = update(retainPrevious = false) {
        it.copy(bookmarks = it.bookmarks.filterNot { bookmark -> bookmark.id == id })
    }

    suspend fun deleteVisits(from: Long, until: Long) = update(retainPrevious = false) {
        it.copy(history = it.history.filterNot { visit -> visit.timeMillis >= from && visit.timeMillis <= until })
    }

    suspend fun deleteVisit(visit: Visit) = update(retainPrevious = false) {
        it.copy(history = it.history.filterNot { item -> item == visit })
    }

    suspend fun forgetSite(domain: String) = update(retainPrevious = false) { data ->
        fun matches(host: String?) = host?.let { it == domain || it.endsWith(".$domain") } == true
        fun matchesUrl(url: String?) = matches(url?.let { java.net.URI(it).host?.lowercase(java.util.Locale.ROOT) })
        fun clean(session: SavedSession?): SavedSession? {
            val kept = session?.tabs?.filterNot { matchesUrl(it.url) }.orEmpty()
            return kept.takeIf { it.isNotEmpty() }?.let { tabs ->
                SavedSession(session?.active?.takeIf { active -> tabs.any { it.id == active } } ?: tabs.first().id, tabs)
            }
        }
        data.copy(
            history = data.history.filterNot { matchesUrl(it.url) },
            preferences = data.preferences.copy(sites = data.preferences.sites.filterKeys { !matches(it) }),
            session = clean(data.session),
            pendingUpdate = data.pendingUpdate?.let { pending -> clean(pending.session)?.let { pending.copy(session = it) } }
        )
    }

    suspend fun bookmarkPages(pages: List<Pair<String, String>>) = update { data ->
        val saved = data.bookmarks.mapTo(mutableSetOf(), Bookmark::url)
        val additions = pages.asSequence().filter { (url, _) -> isWebAddress(url) && saved.add(url) }
            .map { (url, title) -> Bookmark(UUID.randomUUID().toString(), url, title.take(512)) }.toList()
        check(saved.size <= MAX_BOOKMARKS) { "Selection exceeds the $MAX_BOOKMARKS bookmark limit. No changes made." }
        data.copy(bookmarks = data.bookmarks + additions)
    }

    suspend fun saveSession(session: SavedSession?) = update {
        val retained = if (it.preferences.restoreTabs) {
            session
        } else {
            session?.let { current ->
                val pins = current.tabs.filter(SavedTab::pinned)
                pins.takeIf(List<SavedTab>::isNotEmpty)?.let { SavedSession(pins.first().id, pins) }
            }
        }
        // An install can be canceled without restarting. Compare before applying
        // the pinned-only policy so an unchanged handoff still restores all tabs once.
        it.copy(session = retained, pendingUpdate = it.pendingUpdate?.takeIf { pending -> pending.session == session })
    }

    private suspend fun update(retainPrevious: Boolean = true, change: (BrowserData) -> BrowserData) = withContext(Dispatchers.IO) {
        mutex.withLock {
            val current = (library.value as? LibraryState.Ready)?.data
                ?: throw IllegalStateException("The encrypted Dino library is unavailable.")
            val next = change(current)
            if (next != current) {
                // Toolbar toggles and the library's Remove action must have the same recovery behavior.
                file.write(next, retainPrevious && next.bookmarks.size >= current.bookmarks.size)
                library.value = LibraryState.Ready(next)
            }
        }
    }

    private fun libraryKey(allowCreate: Boolean): SecretKey {
        val alias = "dino-browser-library-v1"
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }
        check(allowCreate) { "Dino’s saved library key is missing." }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        fun spec() = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                generator.init(spec().setIsStrongBoxBacked(true).build())
                return generator.generateKey()
            } catch (_: StrongBoxUnavailableException) {
                // Devices without a suitable StrongBox use their standard Android Keystore.
            }
        }
        generator.init(spec().build())
        return generator.generateKey()
    }
}
