package com.shubh26000.dinobrowser.android

import android.content.Intent
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebView
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import com.shubh26000.dinobrowser.browser.PrivateProfiles
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.ToolbarSlot
import com.shubh26000.dinobrowser.data.withSite
import java.net.InetAddress
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.PI
import kotlin.math.sin
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PrivateAndAudioTest {
    @get:Rule val browser = createAndroidComposeRule<MainActivity>()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    @Test
    fun privateWindowUsesIsolatedCookiesAndStorageAndErasesItsProfile() {
        assertTrue("Emulator WebView must support isolated profiles", PrivateProfiles.supported())
        server().use { fixture ->
            val url = root(fixture) + "/empty"
            open(url)
            val regular = activeWeb(browser.activity)
            evaluate(regular, "document.cookie='dino_session=regular; path=/'; localStorage.setItem('profile','regular'); true")
            val baseline = profileNames()
            val historyBefore = (browser.activity.library.state.value as LibraryState.Ready).data.history.size
            val intent = Intent(instrumentation.targetContext, PrivateActivity::class.java)
            lateinit var profileName: String
            ActivityScenario.launch<PrivateActivity>(intent).use { privateWindow ->
                lateinit var privateActivity: PrivateActivity
                privateWindow.onActivity {
                    privateActivity = it
                    assertTrue((it.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0)
                }
                open(url)
                val web = activeWeb(privateActivity)
                assertEquals("\"\"", evaluate(web, "document.cookie"))
                assertEquals("null", evaluate(web, "localStorage.getItem('profile')"))
                evaluate(web, "document.cookie='dino_session=private; path=/'; localStorage.setItem('profile','private'); true")
                assertEquals("\"dino_session=regular\"", evaluate(regular, "document.cookie"))
                assertEquals("\"regular\"", evaluate(regular, "localStorage.getItem('profile')"))
                profileName = (profileNames() - baseline).single { it.startsWith("dino-private-") }
            }
            waitFor {
                var cookies: String? = null
                instrumentation.runOnMainSync {
                    cookies = ProfileStore.getInstance().getProfile(profileName)?.cookieManager?.getCookie(url)
                }
                cookies.isNullOrBlank()
            }
            if (profileName in profileNames()) {
                lateinit var retired: WebView
                instrumentation.runOnMainSync {
                    retired = WebView(browser.activity)
                    WebViewCompat.setProfile(retired, profileName)
                    retired.settings.javaScriptEnabled = true
                    retired.loadUrl(url)
                }
                try {
                    waitFor { evaluate(retired, "document.title") == "\"Dino Test Page\"" }
                    assertEquals("null", evaluate(retired, "localStorage.getItem('profile')"))
                } finally {
                    instrumentation.runOnMainSync { retired.destroy() }
                }
            }
            assertEquals(historyBefore, (browser.activity.library.state.value as LibraryState.Ready).data.history.size)
        }
    }

    @Test
    fun equalizerReleasesDetachedMediaAndClosesDisabledContext() {
        server().use { fixture ->
            open(root(fixture) + "/empty")
            val web = activeWeb(browser.activity)
            waitFor { evaluate(web, "Boolean(window.__dinoAudio && document.body)") == "true" }
            browser.waitForIdle()
            val reads = evaluate(
                web,
                """
                (() => {
                    window.reads = 0;
                    window.AudioContext = class extends AudioContext {
                        constructor() { super(); window.testContext = this; }
                    };
                    window.__dinoAudio.configure({enabled: true, bands: []});
                    const media = document.createElement('audio');
                    Object.defineProperty(media, 'paused', {get() { window.reads++; return true; }});
                    document.body.append(media);
                    media.dispatchEvent(new Event('playing'));
                    media.remove();
                    return window.reads;
                })()
                """.trimIndent()
            )
            assertTrue(reads.toInt() > 0)
            tapWeb(web)
            waitFor { evaluate(web, "Boolean(window.testContext)") == "true" }
            // A removed player must not be polled again by the 120 ms meter.
            SystemClock.sleep(600)
            assertEquals(reads, evaluate(web, "window.reads"))
            evaluate(web, "window.__dinoAudio.configure({enabled: false})")
            waitFor { evaluate(web, "window.testContext.state === 'closed'") == "true" }
        }
    }

    @Test
    fun equalizerChangesRealAudioAndComparisonRestoresDrySignal() {
        server().use { fixture ->
            val library = browser.activity.library
            open(root(fixture) + "/audio")
            val web = activeWeb(browser.activity)
            waitFor { evaluate(web, "Boolean(window.__dinoAudio)") == "true" }
            val original = (library.state.value as LibraryState.Ready).data.preferences
            try {
                runBlocking {
                    library.changePreferences {
                        it.copy(
                            rememberEqualizer = true,
                            soundPreamp = 0,
                            soundLimiter = true,
                            soundCrossfeed = true,
                            stereoWidth = 125,
                            soundCompareToggle = true,
                            toolbar = listOf(ToolbarSlot.Home, ToolbarSlot.Sound, ToolbarSlot.Tabs, ToolbarSlot.Menu)
                        )
                            .withSite("127.0.0.1") { SitePreferences(equalizer = true, bands = List(10) { index -> if (index == 5) 10 else 0 }) }
                    }
                }
                browser.waitForIdle()
                tapWeb(web)
                var measured = JSONObject()
                waitFor(12_000) {
                    measured = JSONObject(evaluate(web, "window.__dinoAudio.status()"))
                    measured.optString("mode") == "active" && measured.optDouble("input", 0.0) > 0.002
                }
                assertTrue("10 dB boost should increase the 1 kHz signal: " + measured, measured.getDouble("output") > measured.getDouble("input") * 1.6)
                browser.onNodeWithContentDescription("Sound").performClick()
                browser.onNodeWithText("Compare audio").performSemanticsAction(SemanticsActions.OnClick)
                val provider = WebViewCompat.getCurrentWebViewPackage(browser.activity)?.versionName.orEmpty()
                var originalPlayback = false
                waitFor(failure = { "Comparison did not restore the dry signal. Last audio reading: $measured" }) {
                    measured = JSONObject(evaluate(web, "window.__dinoAudio.status()"))
                    val input = measured.optDouble("input", 0.0)
                    val output = measured.optDouble("output", 0.0)
                    val mode = measured.optString("mode")
                    // WebView 133 and 134 on API 36 can drop capture during
                    // comparison. Check that Dino resumes native audio in that case.
                    originalPlayback = provider.substringBefore('.') in setOf("133", "134") && mode == "direct"
                    originalPlayback || (mode == "compare" && input > 0.002 && output / input in 0.8..1.25)
                }
                if (originalPlayback) {
                    val position = evaluate(web, "document.getElementById('tone').currentTime").toDouble()
                    waitFor(failure = { "WebView $provider did not resume original playback" }) {
                        evaluate(
                            web,
                            "(() => { const tone = document.getElementById('tone'); " +
                                "return !tone.muted && !tone.paused && tone.volume > 0 && tone.currentTime !== $position; })()"
                        ) == "true"
                    }
                    // The EQ must also reattach after the fallback on WebView 134.
                    if (provider.startsWith("133.")) return
                }
                browser.onNode(hasText("Original audio") and hasClickAction()).performSemanticsAction(SemanticsActions.OnClick)
                waitFor(failure = { "Turning off comparison did not restore the equalizer. Last audio reading: $measured" }) {
                    measured = JSONObject(evaluate(web, "window.__dinoAudio.status()"))
                    val input = measured.optDouble("input", 0.0)
                    measured.optString("mode") == "active" && input > 0.002 && measured.optDouble("output", 0.0) > input * 1.6
                }
            } finally {
                runBlocking { library.changePreferences { original } }
            }
        }
    }

    private fun open(url: String) {
        browser.waitUntil(15_000) {
            browser.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        browser.onNode(
            SemanticsMatcher("address pill") { node ->
                node.config.getOrNull(SemanticsActions.OnClick)?.label == "Edit address"
            }
        ).performClick()
        browser.onNode(hasSetTextAction()).performTextReplacement(url)
        browser.onNodeWithContentDescription("Go").performClick()
        waitFor { browser.onAllNodesWithContentDescription("Reload Dino Test Page").fetchSemanticsNodes().isNotEmpty() }
    }

    private fun activeWeb(activity: android.app.Activity): WebView {
        var result: WebView? = null
        waitFor {
            instrumentation.runOnMainSync { result = find(activity.window.decorView) }
            result != null
        }
        return requireNotNull(result)
    }

    private fun find(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) for (i in 0 until view.childCount) find(view.getChildAt(i))?.let { return it }
        return null
    }

    private fun evaluate(web: WebView, script: String): String {
        val output = ArrayBlockingQueue<String>(1)
        instrumentation.runOnMainSync { web.evaluateJavascript(script) { output.offer(it ?: "null") } }
        return output.poll(5, TimeUnit.SECONDS) ?: error("WebView evaluation timed out.")
    }

    private fun profileNames(): Set<String> {
        var result = emptySet<String>()
        instrumentation.runOnMainSync { result = ProfileStore.getInstance().allProfileNames.toSet() }
        return result
    }

    private fun tapWeb(view: WebView) {
        val at = IntArray(2)
        val center = IntArray(2)
        instrumentation.runOnMainSync {
            view.getLocationOnScreen(at)
            center[0] = at[0] + view.width / 2
            center[1] = at[1] + view.height / 2
        }
        val now = SystemClock.uptimeMillis()
        for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            val event = MotionEvent.obtain(now, SystemClock.uptimeMillis(), action, center[0].toFloat(), center[1].toFloat(), 0)
            try {
                instrumentation.sendPointerSync(event)
            } finally {
                event.recycle()
            }
        }
    }

    private fun waitFor(timeout: Long = 8_000, failure: () -> String = { "The expected browser state did not arrive." }, condition: () -> Boolean) {
        val limit = SystemClock.uptimeMillis() + timeout
        do {
            if (condition()) return
            SystemClock.sleep(125)
        } while (SystemClock.uptimeMillis() < limit)
        error(failure())
    }

    private fun server(): MockWebServer = MockWebServer().apply {
        start(InetAddress.getByName("127.0.0.1"), 0)
        dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = when (request.path) {
                "/audio" -> html(
                    """<meta name="viewport" content="width=device-width,initial-scale=1">
                    <title>Dino Test Page</title><audio id="tone" src="/tone.wav" loop preload="auto"></audio>
                    <button style="position:fixed;inset:0;width:100%;height:100%" onclick="document.getElementById('tone').play()">Play tone</button>"""
                )
                "/empty" -> html("<title>Dino Test Page</title><h1>Profile fixture</h1>")
                "/tone.wav" -> MockResponse().setHeader("Content-Type", "audio/wav").setBody(Buffer().write(tone()))
                else -> MockResponse().setResponseCode(404)
            }
        }
    }

    private fun root(fixture: MockWebServer) = "http://127.0.0.1:" + fixture.port
    private fun html(text: String) = MockResponse().setHeader("Content-Type", "text/html; charset=utf-8").setBody(text)

    private fun tone(): ByteArray {
        val sampleRate = 16000
        val samples = sampleRate * 12
        val out = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()).putInt(36 + samples * 2).put("WAVEfmt ".toByteArray()).putInt(16)
        out.putShort(1).putShort(1).putInt(sampleRate).putInt(sampleRate * 2).putShort(2).putShort(16)
        out.put("data".toByteArray()).putInt(samples * 2)
        repeat(samples) { out.putShort((1400 * sin(2 * PI * 1000 * it / sampleRate)).toInt().toShort()) }
        return out.array()
    }
}
