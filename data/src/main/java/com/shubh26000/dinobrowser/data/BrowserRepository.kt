package com.shubh26000.dinobrowser.data

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import java.io.File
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

class BrowserRepository(context: Context) {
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
                if (all.bookmarks.size >= MAX_BOOKMARKS) return@update all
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
                file.write(next, retainPrevious)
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
