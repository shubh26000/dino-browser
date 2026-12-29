package com.shubh26000.dinobrowser.browser

import android.graphics.Bitmap
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.platform.app.InstrumentationRegistry
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.SiteExtension
import java.io.ByteArrayOutputStream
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

    @Test fun samplesLargeCustomWallpaper() {
        val source = Bitmap.createBitmap(4096, 1024, Bitmap.Config.ARGB_8888)
        val bytes = ByteArrayOutputStream()
        source.compress(Bitmap.CompressFormat.PNG, 100, bytes)
        source.recycle()
        val result = sampledPhoto(bytes.toByteArray())
        assertEquals(2048, result.width)
        assertEquals(512, result.height)
        result.recycle()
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
