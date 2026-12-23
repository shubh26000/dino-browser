package com.shubh26000.dinobrowser.data

import android.net.Uri
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryRegressionTest {
    private val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    private val repo = BrowserRepository(ctx)
    private val data get() = (repo.state.value as LibraryState.Ready).data

    private fun checkData(block: suspend () -> Unit) {
        runBlocking {
            repo.open()
            repo.resetLibrary()
            try {
                block()
            } finally {
                repo.resetLibrary()
            }
        }
    }

    @Test fun longLinkRoundTrip() = checkData {
        val url = "https://example.org/" + "a".repeat(4100)
        repo.toggleBookmark("https://example.com/", "Short")
        repo.toggleBookmark(url, "Long")
        assertEquals(2, data.bookmarks.size)
        val target = Uri.fromFile(File(ctx.cacheDir, "links.dinolinks"))
        repo.exportLinks(target, "test-passphrase".toCharArray())
        repo.resetLibrary()
        assertEquals(2, repo.importLinks(target, "test-passphrase".toCharArray()))
        assertTrue(data.bookmarks.any { it.url == url })
    }

    @Test fun fullHtmlRoundTrip() = checkData {
        val url = "https://example.org/" + "a".repeat(2200)
        repo.bookmarkPages(List(1500) { url + it to "Page " + it })
        val file = File(ctx.cacheDir, "bookmarks.html")
        repo.exportBookmarks(Uri.fromFile(file))
        assertTrue(file.length() > 3 * 1024 * 1024)
        repo.resetLibrary()
        assertEquals(1500, repo.importBookmarks(Uri.fromFile(file)))
    }

    @Test fun newerSessionAfterInterruptedUpdate() = checkData {
        fun make(id: String) = SavedSession(id, listOf(SavedTab(id, "https://example.org/" + id, id, false, 1)))
        repo.saveSession(make("old"))
        repo.stageUpdateSession(25, make("old"))
        assertNull(repo.takeUpdateSession(24))
        repo.saveSession(make("current"))
        val reopened = BrowserRepository(ctx)
        reopened.open()
        val restore = reopened.takeUpdateSession(25) ?: (reopened.state.value as LibraryState.Ready).data.session
        assertEquals("current", restore?.active)
    }

    @Test fun laterTabChangesSupersedeStagingWithoutRestart() = checkData {
        val old = SavedSession("a", listOf(SavedTab("a", "https://example.org/", "Page", false, 1)))
        val home = SavedSession("b", listOf(SavedTab("b", null, "", false, 2)))
        repo.stageUpdateSession(25, old)
        repo.saveSession(home)
        assertNull(repo.takeUpdateSession(25))
        assertEquals(home, data.session)
    }

    @Test fun successfulUpdateRestoresTabsOnlyOnceEvenWithStartupRestoreOff() = checkData {
        repo.changePreferences { it.copy(restoreTabs = false) }
        val session = SavedSession("a", listOf(SavedTab("a", "https://example.org/", "Page", false, 1)))
        repo.stageUpdateSession(25, session)
        repo.saveSession(session)
        assertNull(data.session)
        val reopened = BrowserRepository(ctx)
        reopened.open()
        assertEquals(session, reopened.takeUpdateSession(25))
        assertNull(reopened.takeUpdateSession(25))
    }

    @Test fun escapedLongHtmlLinkRoundTrips() = checkData {
        val url = "https://example.org/it's?" + "a&".repeat(3000)
        val target = Uri.fromFile(File(ctx.cacheDir, "escaped.html"))
        repo.toggleBookmark(url, "Long")
        repo.exportBookmarks(target)
        repo.resetLibrary()
        assertEquals(1, repo.importBookmarks(target))
        assertEquals(url, data.bookmarks.single().url)
    }

    @Test fun longVisitDeduplication() = checkData {
        val url = "https://example.org/"
        repo.addVisit(url, "a".repeat(513))
        repo.addVisit(url, "a".repeat(513))
        assertEquals(1, data.history.size)
    }

    @Test fun htmlRoundTripNonLatin() = checkData {
        val url = "https://example.org/test"
        val title = "中文 हिन्दी — ✓"
        repo.toggleBookmark(url, title, "資料")
        val file = File(ctx.cacheDir, "international.html")
        repo.exportBookmarks(Uri.fromFile(file))
        repo.resetLibrary()
        assertEquals(1, repo.importBookmarks(Uri.fromFile(file)))
        assertEquals(title, data.bookmarks.single().title)
        assertEquals("資料", data.bookmarks.single().folder)
    }
}
