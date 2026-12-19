package com.shubh26000.dinobrowser.data

import android.content.Context
import android.net.Uri
import android.os.Build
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
        val portable = snapshot.copy(preferences = snapshot.preferences.copy(menuActionCounts = emptyMap()))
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
            restored.copy(preferences = restored.preferences.copy(menuActionCounts = current.preferences.menuActionCounts))
        }
    }

    suspend fun exportBookmarks(target: Uri) = withContext(Dispatchers.IO) {
        val all = (library.value as? LibraryState.Ready)?.data?.bookmarks ?: error("The library is unavailable.")
        val html = buildString {
            append("<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n<TITLE>Dino bookmarks</TITLE>\n<DL><p>\n")
            for ((folder, items) in all.groupBy(Bookmark::folder)) {
                if (folder.isNotEmpty()) append("<DT><H3>").append(Html.escapeHtml(folder)).append("</H3>\n<DL><p>\n")
                for (bookmark in items) {
                    append("<DT><A HREF=\"")
                    append(Html.escapeHtml(bookmark.url).replace("\"", "&quot;"))
                    append("\">").append(Html.escapeHtml(bookmark.title)).append("</A>\n")
                }
                if (folder.isNotEmpty()) append("</DL><p>\n")
            }
            append("</DL><p>\n")
        }
        context.contentResolver.openOutputStream(target, "wt")?.bufferedWriter()?.use { it.write(html) } ?: error("Could not save bookmarks.")
    }

    suspend fun importBookmarks(source: Uri): Int {
        val parsed = withContext(Dispatchers.IO) {
            val text = readDocument(source, 3 * 1024 * 1024).toString(Charsets.UTF_8)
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
            if (pending != null && pending.versionCode == installedCode) {
                result = pending.session
                current.copy(pendingUpdate = null)
            } else if (pending != null && pending.versionCode < installedCode) {
                current.copy(pendingUpdate = null)
            } else {
                current
            }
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
        val BOOKMARK_LINK = Regex(
            """<a\b[^>]*?\bhref\s*=\s*(["'])([^"'<>]{1,8192})\1[^>]*>(.{0,8192}?)</a\s*>|<h3\b[^>]*>(.{0,2048}?)</h3\s*>|</?dl\b[^>]*>""",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
        )
    }

    suspend fun addVisit(url: String, title: String) {
        if (!isWebAddress(url)) return
        update {
            if (it.history.firstOrNull()?.let { last -> last.url == url && last.title == title } == true) return@update it
            val date = System.currentTimeMillis()
            it.copy(history = (listOf(Visit(url, title.take(512), date)) + it.history).take(MAX_VISITS))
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
        it.copy(session = retained)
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
