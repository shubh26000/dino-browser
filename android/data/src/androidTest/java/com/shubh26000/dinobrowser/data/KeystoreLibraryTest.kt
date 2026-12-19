package com.shubh26000.dinobrowser.data

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class KeystoreLibraryTest {
    @Test
    fun bookmarkOverflowLeavesTheLibraryUnchanged() = runBlocking {
        val library = BrowserRepository(InstrumentationRegistry.getInstrumentation().targetContext)
        library.open()
        val before = library.state.value
        val pages = (1..1501).map { "https://example.org/cap/$it" to "Page" }
        val result = runCatching { library.bookmarkPages(pages) }
        assertTrue(result.exceptionOrNull()?.message?.contains("1500") == true)
        assertEquals(before, library.state.value)
    }

    @Test
    fun bookmarkFolderRoundTrip() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val library = BrowserRepository(context)
        val url = "https://example.org/roundtrip?a=1&b=2"
        val target = File(context.cacheDir, "folder-test.html")
        library.open()
        library.toggleBookmark(url, "Docs & notes", "Music & audio")
        library.exportBookmarks(android.net.Uri.fromFile(target))
        library.toggleBookmark(url, "")
        assertEquals(1, library.importBookmarks(android.net.Uri.fromFile(target)))
        val entry = (library.state.value as LibraryState.Ready).data.bookmarks.single { it.url == url }
        assertEquals("Music & audio", entry.folder)
        assertEquals("Docs & notes", entry.title)
        library.deleteBookmark(entry.id)
        target.delete()
        Unit
    }

    @Test
    fun removingBookmarkWithToolbarAlsoClearsThePreviousRecoveryCopy() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val library = BrowserRepository(context)
        val url = "https://example.org/toolbar-removal"
        library.open()
        library.bookmarkPages(listOf(url to "Toolbar test"))
        library.toggleBookmark(url, "Toolbar test")
        assertFalse(File(context.noBackupFilesDir, "browser-data.enc.bak").exists())
        val reopened = BrowserRepository(context)
        reopened.open()
        assertFalse((reopened.state.value as LibraryState.Ready).data.bookmarks.any { it.url == url })
    }

    @Test
    fun savesAndReopensAnAndroidKeystoreLibrary() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val first = BrowserRepository(context)
        first.open()
        first.changePreferences { it.copy(engine = SearchEngine.DuckDuckGo, theme = BrowserTheme.Night) }
        first.toggleBookmark("https://example.com/private-library-test", "Bookmark")
        val expected = first.state.value
        val reopened = BrowserRepository(context)
        reopened.open()
        assertEquals(expected, reopened.state.value)
        val ciphertext = File(context.noBackupFilesDir, "browser-data.enc").readBytes()
        assertFalse(ciphertext.toString(Charsets.ISO_8859_1).contains("private-library-test"))
        val bookmark = (expected as LibraryState.Ready).data.bookmarks.single()
        reopened.deleteBookmark(bookmark.id)
    }
}
