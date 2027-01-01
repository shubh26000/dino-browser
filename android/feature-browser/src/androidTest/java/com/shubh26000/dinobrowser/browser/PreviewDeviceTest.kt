package com.shubh26000.dinobrowser.browser

import android.graphics.Bitmap
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.platform.app.InstrumentationRegistry
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.SiteExtension
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PreviewDeviceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext

    @Test fun offlineHostIndexMatchesParentsWithoutContactingSites() = runBlocking {
        LocalSafety.prepare(context)
        assertTrue(LocalSafety.count > 100000)
        val first = context.assets.open("tif.txt").bufferedReader().useLines { lines -> lines.first { it.isNotEmpty() && !it.startsWith("#") } }
        assertTrue(LocalSafety.listed("sub.$first"))
        assertTrue(!LocalSafety.listed("www.example.org"))
        assertTrue(LocalSafety.pageScript.isNotBlank())
    }

    @Test fun homeNeverResurrectsWebPreviewsAndClosedTabsStayClosed() {
        instrumentation.runOnMainSync {
            val tabs = WebTabs(context, null, { com.shubh26000.dinobrowser.data.Preferences() }, { _, _ -> }, { _, _, _, _ -> }, {})
            try {
                val first = tabs.active
                first.atHome = false
                first.url = "https://example.org/"
                first.thumbnail = Bitmap.createBitmap(30, 30, Bitmap.Config.ARGB_8888)
                first.thumbnailViewport = ThumbnailViewport(30, 30, 0, 0)
                assertNotNull(first.visibleThumbnail)
                first.progress = 55
                assertNull(first.visibleThumbnail)
                first.progress = 100
                tabs.home()
                assertNull(first.thumbnail)
                assertNull(first.thumbnailViewport)
                assertNull(first.visibleThumbnail)
                val next = requireNotNull(tabs.newTab())
                tabs.close(first)
                tabs.select(first)
                tabs.close(first)
                assertTrue(tabs.active === next)
                assertEquals(1, tabs.tabs.size)
                repeat(11) { assertNotNull(tabs.newTab()) }
                assertNull(tabs.newTab())
                tabs.closeOthers()
                assertEquals(1, tabs.tabs.size)
                tabs.close(tabs.active)
                assertTrue(tabs.active.atHome && tabs.active in tabs.tabs)
                assertEquals(1, tabs.tabs.size)
            } finally {
                tabs.dispose()
            }
            assertNull(tabs.newTab())
        }
    }

    @Test fun pullRefreshTracksDragAndCancelsCleanly() {
        instrumentation.runOnMainSync {
            val web = WebView(context)
            val prefs = com.shubh26000.dinobrowser.data.Preferences(pullRefresh = true)
            var calls = 0
            var drag = 0f
            try {
                installPageGestures(web, { prefs }, { true }, { false }, {}, { calls++ }, { drag = it })
                // A detached WebView queues posted tasks until attachment. Check the drag and cancellation here.
                val density = context.resources.displayMetrics.density
                fun touch(action: Int, y: Float) {
                    val event = android.view.MotionEvent.obtain(0, 1, action, 40f, y * density, 0)
                    web.dispatchTouchEvent(event)
                    event.recycle()
                }
                touch(android.view.MotionEvent.ACTION_DOWN, 15f)
                touch(android.view.MotionEvent.ACTION_MOVE, 85f)
                assertTrue(drag in 0.4f..0.65f)
                touch(android.view.MotionEvent.ACTION_MOVE, 155f)
                assertTrue(drag >= 1f)
                touch(android.view.MotionEvent.ACTION_CANCEL, 155f)
                assertEquals(0f, drag)
                assertEquals(0, calls)
            } finally {
                web.destroy()
            }
        }
    }

    @Test fun offlineWallpapersCanAllBeDecoded() {
        assertEquals(40, landscapeCredits.size)
        landscapeCredits.keys.forEach {
            val image = requireNotNull(readWallpaper(context, it, android.graphics.BitmapFactory.Options().apply { inSampleSize = 8 }))
            assertTrue(image.width > 0 && image.height > 0)
            image.recycle()
        }
    }

    @Test fun protectedPageStartsWithReducedDeviceAccess() = runBlocking {
        val result = CompletableDeferred<String>()
        lateinit var web: WebView
        instrumentation.runOnMainSync {
            web = WebView(context)
            web.settings.javaScriptEnabled = true
            androidx.webkit.WebViewCompat.addDocumentStartJavaScript(web, PROTECTED_API_LIMITS, setOf("*"))
            web.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) {
                    view.evaluateJavascript("window.firstScript") { result.complete(it) }
                }
            }
            web.loadDataWithBaseURL("https://fixture.example/", "<script>window.firstScript = !window.RTCPeerConnection && !navigator.clipboard && !navigator.hardwareConcurrency</script>", "text/html", "UTF-8", null)
        }
        try {
            assertEquals("true", withTimeout(10000) { result.await() })
        } finally {
            instrumentation.runOnMainSync { web.destroy() }
        }
    }

    @Test fun limitsDocumentScriptAndStyleToAllowedSite() = runBlocking {
        suspend fun visit(site: String): String {
            val result = CompletableDeferred<String>()
            lateinit var web: WebView
            instrumentation.runOnMainSync {
                web = WebView(context)
                web.settings.javaScriptEnabled = true
                val extension = SiteExtension("Color", "https://example.org", "body{color:rgb(1,2,3)}", "document.title='changed';")
                assertNull(installExtension(web, extension.copy(enabled = false)))
                assertNotNull(installExtension(web, extension))
                web.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String) {
                        view.evaluateJavascript("document.title + getComputedStyle(document.body).color") { result.complete(it) }
                    }
                }
                web.loadDataWithBaseURL("https://$site/", "<title>original</title><body>Test</body>", "text/html", "utf-8", null)
            }
            return try {
                withTimeout(15000) { result.await() }
            } finally {
                instrumentation.runOnMainSync { web.destroy() }
            }
        }
        assertEquals("\"changedrgb(1, 2, 3)\"", visit("example.org"))
        assertTrue(visit("other.example.org").contains("original"))
    }

    @Test fun resumesVerifiedPartialAfterProfileReopen() = exerciseDownload(true)

    @Test fun restartsWhenServerCannotValidate() = exerciseDownload(false)

    private fun exerciseDownload(supportsRange: Boolean) = runBlocking {
        val library = BrowserRepository(context)
        library.open()
        library.resetLibrary()
        val server = MockWebServer()
        val body = "0123456789ABCDEF".repeat(16384)
        val etag = "\"first\""
        val response = MockResponse().setBody(body).throttleBody(8192, 100, TimeUnit.MILLISECONDS)
        if (supportsRange) response.setHeader("ETag", etag)
        server.enqueue(response)
        val url = server.url("/file").toString()
        ManagedDownloads.enqueue(context, library, url, "download.txt")
        val id = (library.state.value as LibraryState.Ready).data.transfers.single().id
        val file = File(context.noBackupFilesDir, "transfer-$id")
        try {
            withTimeout(12000) {
                while (file.length() == 0L) delay(20)
                ManagedDownloads.pause(id)
                while (id in ManagedDownloads.progress.value) delay(20)
            }
            val start = file.length().toInt()
            assertTrue(start in 1 until body.length)
            server.takeRequest(2, TimeUnit.SECONDS)
            val expected = if (supportsRange) body else "changed"
            server.enqueue(
                if (supportsRange) {
                    MockResponse().setResponseCode(206).setHeader("ETag", etag)
                        .setHeader("Content-Range", "bytes $start-" + (body.length - 1) + "/" + body.length)
                        .setBody(body.drop(start))
                } else {
                    MockResponse().setBody(expected)
                }
            )
            val reopened = BrowserRepository(context)
            reopened.open()
            ManagedDownloads.resume(context, reopened, id)
            val request = requireNotNull(server.takeRequest(5, TimeUnit.SECONDS))
            assertEquals(if (supportsRange) "bytes=$start-" else null, request.getHeader("Range"))
            assertEquals(if (supportsRange) etag else null, request.getHeader("If-Range"))
            withTimeout(12000) {
                while (!(reopened.state.value as LibraryState.Ready).data.transfers.single().complete) delay(25)
            }
            assertEquals(expected, file.readText())
            ManagedDownloads.remove(context, reopened, setOf(id))
            assertTrue(!file.exists())
        } finally {
            ManagedDownloads.discard(context, setOf(id))
            server.shutdown()
        }
    }
}
