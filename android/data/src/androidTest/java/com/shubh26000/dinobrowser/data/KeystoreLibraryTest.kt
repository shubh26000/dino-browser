package com.shubh26000.dinobrowser.data

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class KeystoreLibraryTest {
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
