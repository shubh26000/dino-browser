package com.shubh26000.dinobrowser.android

import android.content.Intent
import android.net.Uri
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.activity.BackEventCompat
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.ToolbarSlot
import java.lang.ref.ReferenceQueue
import java.lang.ref.WeakReference
import java.net.InetAddress
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class BrowserNavigationTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun localLookalikeStopsBeforeDisplayingContent() {
        open("https://accounts.google.com.example.invalid/")
        compose.waitUntil(15_000) {
            compose.onAllNodesWithText("Dino Shields stopped", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun browsesLocalPagesAndReturnsToABookmarkedPage() {
        MockWebServer().use { server ->
            val runId = UUID.randomUUID().toString().take(8)
            val firstPage = "Dino Fixture One " + runId
            val secondPage = "Dino Fixture Two " + runId
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val title = when (request.path) {
                        "/first" -> firstPage
                        "/second" -> secondPage
                        else -> return MockResponse().setResponseCode(404)
                    }
                    return MockResponse().setHeader("Content-Type", "text/html; charset=utf-8")
                        .setBody("<!doctype html><title>" + title + "</title><h1>" + title + "</h1>")
                }
            }
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            val base = "http://127.0.0.1:" + server.port
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            compose.onNode(
                SemanticsMatcher("tab count") { node ->
                    node.config.getOrNull(SemanticsProperties.ContentDescription)
                        ?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
                }
            ).assertIsDisplayed()
            open(base + "/first?utm_source=compose")
            awaitPage(firstPage)
            compose.onNodeWithContentDescription("Bookmark page").performClick()
            compose.waitUntil(10_000) {
                compose.activity.library.state.value.let { value ->
                    (value as? LibraryState.Ready)?.data?.bookmarks?.any { it.title == firstPage } == true
                }
            }
            open(base + "/second")
            awaitPage(secondPage)
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithContentDescription("Back").performClick()
            awaitPage(firstPage)
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithContentDescription("Forward").performClick()
            awaitPage(secondPage)
            panelAction("Bookmarks")
            compose.onNodeWithContentDescription("Search bookmarks").performTextReplacement("missing-" + runId)
            compose.onNodeWithText("No bookmarks found").assertIsDisplayed()
            compose.onNodeWithContentDescription("Clear bookmark search").performClick()
            compose.onNodeWithText("No bookmarks found").assertDoesNotExist()
            compose.onNodeWithContentDescription("Search bookmarks").performTextReplacement(runId)
            compose.onNodeWithText(firstPage).assertIsDisplayed().performClick()
            awaitPage(firstPage)
            panelAction("Remove bookmark")
        }
    }

    @Test
    fun zoomsTheWholePageAndResetsWithoutClippingText() {
        MockWebServer().use { server ->
            server.enqueue(
                MockResponse().setHeader("Content-Type", "text/html; charset=utf-8").setBody(
                    """<!doctype html>
                        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=3">
                        <title>Dino Zoom Fixture</title>
                        <div id="field" style="height:24px; overflow:hidden; font:16px/24px sans-serif">
                          <span id="label">Search the page</span>
                        </div>
                    """.trimIndent()
                )
            )
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val library = compose.activity.library
            val original = (library.state.value as LibraryState.Ready).data.preferences
            val host = "127.0.0.1"
            try {
                runBlocking { library.changePreferences { it.copy(defaultZoom = 200, sites = it.sites - host) } }
                open("http://$host:${server.port}/")
                awaitPage("Dino Zoom Fixture")
                assertPageZoom(2.0)

                compose.onNodeWithContentDescription("Browser menu").performClick()
                compose.onNodeWithText("Reset page zoom to 100%").performClick()
                assertPageZoom(1.0)
                assertEquals(200, (library.state.value as LibraryState.Ready).data.preferences.defaultZoom)
            } finally {
                runBlocking {
                    library.changePreferences {
                        it.copy(defaultZoom = original.defaultZoom, sites = it.sites - host + original.sites.filterKeys { key -> key == host })
                    }
                }
            }
        }
    }

    private fun assertPageZoom(expected: Double) {
        val evaluated = CountDownLatch(1)
        val response = AtomicReference<String>()
        compose.runOnIdle {
            val web = checkNotNull(findWebView(compose.activity.window.decorView))
            assertEquals(100, web.settings.textZoom)
            web.evaluateJavascript(
                """[
                    visualViewport.scale,
                    getComputedStyle(document.getElementById('label')).fontSize,
                    document.getElementById('label').getBoundingClientRect().bottom <=
                        document.getElementById('field').getBoundingClientRect().bottom
                ]
                """.trimIndent()
            ) {
                response.set(it)
                evaluated.countDown()
            }
        }
        assertTrue("WebView did not return its zoom metrics", evaluated.await(5, TimeUnit.SECONDS))
        val metrics = JSONArray(response.get())
        assertTrue("Expected page zoom $expected, received ${metrics.getDouble(0)}", abs(metrics.getDouble(0) - expected) < 0.05)
        assertEquals("16px", metrics.getString(1))
        assertTrue("The label clips outside its fixed-height field", metrics.getBoolean(2))
    }

    @Test
    fun toolbarBlendsPageColorsAndKeepsItsHeightDuringNavigation() {
        MockWebServer().use { server ->
            val finishNavigation = CountDownLatch(1)
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val html = when (request.path) {
                        "/warm" -> """<meta name="theme-color" content="#f70"><title>Dino Warm</title><body style="background:blue">Warm</body>"""
                        "/cool" -> {
                            finishNavigation.await(20, TimeUnit.SECONDS)
                            """<title>Dino Cool</title><body style="background:rgb(0,85,255)">Cool</body>"""
                        }
                        else -> return MockResponse().setResponseCode(404)
                    }
                    return MockResponse().setHeader("Content-Type", "text/html; charset=utf-8").setBody("<!doctype html>$html")
                }
            }
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            val base = "http://127.0.0.1:${server.port}"
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val library = compose.activity.library
            val original = (library.state.value as LibraryState.Ready).data.preferences
            try {
                runBlocking {
                    library.changePreferences {
                        it.withLayout(BrowserLayout.Classic).copy(theme = BrowserTheme.Dark, matchSiteColors = true, motion = MotionMode.System)
                    }
                }
                open("$base/warm")
                awaitPage("Dino Warm")
                compose.waitUntil(8_000) { toolbarTone().let { it.red > it.blue + .08f } }
                val warm = toolbarTone()
                val viewport = pageViewport()

                open("$base/cool")
                compose.waitUntil(8_000) {
                    compose.onAllNodesWithContentDescription("Stop loading").fetchSemanticsNodes().isNotEmpty()
                }
                assertEquals(warm, toolbarTone())
                assertEquals(viewport, pageViewport())

                finishNavigation.countDown()
                awaitPage("Dino Cool")
                compose.waitUntil(8_000) { toolbarTone().let { it.blue > it.red + .08f } }
                assertEquals(viewport, pageViewport())

                runBlocking { library.changePreferences { it.copy(matchSiteColors = false) } }
                compose.waitUntil(8_000) { toolbarTone().let { it.blue - it.red < .06f } }
            } finally {
                finishNavigation.countDown()
                runBlocking {
                    library.changePreferences {
                        it.withLayout(original.layout).copy(theme = original.theme, matchSiteColors = original.matchSiteColors, motion = original.motion)
                    }
                }
            }
        }
    }

    private fun toolbarTone(): Color {
        val image = compose.onNodeWithTag("browser-address-surface").captureToImage().toPixelMap()
        return image[image.width * 3 / 5, image.height * 3 / 4]
    }

    @Test
    fun forgetSiteClearsCookiesHistoryAndClosesTheTab() {
        assumeTrue(WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA))
        MockWebServer().use { server ->
            val title = "Dino Forget Fixture"
            server.enqueue(
                MockResponse().setHeader("Content-Type", "text/html; charset=utf-8")
                    .setHeader("Set-Cookie", "dino_forget_fixture=yes; Path=/")
                    .setBody("<!doctype html><title>$title</title><h1>$title</h1>")
            )
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            val url = "http://127.0.0.1:${server.port}/forget"
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            open(url)
            awaitPage(title)
            val library = compose.activity.library
            compose.waitUntil(8_000) {
                (library.state.value as LibraryState.Ready).data.history.any { it.url == url } &&
                    CookieManager.getInstance().getCookie(url)?.contains("dino_forget_fixture=yes") == true
            }
            compose.onNodeWithContentDescription("Site information and Shields").performClick()
            compose.onNode(hasScrollAction()).performScrollToNode(hasText("Forget this site"))
            compose.onNodeWithText("Forget this site").performClick()
            compose.onNodeWithText("Forget").performClick()
            compose.waitUntil(10_000) {
                (library.state.value as LibraryState.Ready).data.history.none { it.url == url } &&
                    CookieManager.getInstance().getCookie(url)?.contains("dino_forget_fixture=yes") != true
            }
            assertEquals(0, compose.onAllNodesWithContentDescription("Reload " + title).fetchSemanticsNodes().size)
        }
    }

    @Test
    fun commandSearchFindsSettingsByAliasAndDeepLinksToTheControl() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences
        try {
            runBlocking { library.changePreferences { it.copy(keepSiteData = false, tiles = listOf(PanelTile.SiteData)) } }
            panelAction("Keep site data between sessions", "sign out")
            compose.onNodeWithText("Keep site data between sessions").assertIsDisplayed().performClick()
            compose.waitUntil(10_000) { (library.state.value as LibraryState.Ready).data.preferences.keepSiteData }
            compose.onNodeWithContentDescription("Return to browser").performClick()
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithText("Keep site data between sessions").assertIsDisplayed().performClick()
            compose.waitUntil(10_000) { !(library.state.value as LibraryState.Ready).data.preferences.keepSiteData }
        } finally {
            runBlocking { library.changePreferences { it.copy(keepSiteData = original.keepSiteData, tiles = original.tiles) } }
        }
    }

    @Test
    fun classicDockAndMenuExposePrimaryActionsAndSettings() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences
        try {
            runBlocking {
                library.changePreferences {
                    it.withLayout(BrowserLayout.Classic).copy(toolbar = ToolbarSlot.default, tiles = PanelTile.default, engine = SearchEngine.Google)
                }
            }
            compose.onNodeWithContentDescription("Start page").performClick()
            compose.onNodeWithContentDescription("Search engine: Google").performTouchInput { longClick() }
            compose.onNodeWithText("DuckDuckGo").performClick()
            compose.waitUntil(8_000) { (library.state.value as LibraryState.Ready).data.preferences.engine == SearchEngine.DuckDuckGo }
            compose.onNodeWithText("Search DuckDuckGo or enter address").assertIsDisplayed()
            compose.onNodeWithContentDescription("Bookmarks").assertIsDisplayed()
            compose.onNodeWithContentDescription("Search the web").assertIsDisplayed().performClick()
            compose.onNode(hasSetTextAction()).assertIsDisplayed()
            compose.onNodeWithContentDescription("Close address editing").performClick()
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNode(hasSetTextAction()).assertDoesNotExist()
            compose.onNodeWithText("New tab").assertIsDisplayed()
            compose.onNodeWithText("History").assertIsDisplayed()
            compose.onNodeWithText("Downloads").assertIsDisplayed()
            compose.onNode(hasScrollAction() and hasAnyAncestor(isDialog())).performScrollToNode(hasText("Settings"))
            compose.onNodeWithText("Settings").assertIsDisplayed().performClick()
            compose.onNodeWithText("Search settings").assertIsDisplayed()
            compose.onNodeWithContentDescription("Customize start page").assertIsDisplayed()
            compose.onNodeWithText("Modified").performClick()
            compose.onNodeWithContentDescription("Back to settings").performClick()
            if (BuildConfig.FLAVOR == "github") {
                compose.onNodeWithText("Updates").assertIsDisplayed().performClick()
                compose.onNodeWithText("Choose a signed APK").assertIsDisplayed()
            }
        } finally {
            runBlocking {
                library.changePreferences {
                    it.withLayout(original.layout).copy(toolbar = original.toolbar, tiles = original.tiles, engine = original.engine)
                }
            }
        }
    }

    @Test
    fun floatingDockCompactsAndExpandsWithoutResizingThePage() {
        MockWebServer().use { server ->
            val title = "Dino Dock Fixture"
            server.enqueue(
                MockResponse().setHeader("Content-Type", "text/html; charset=utf-8")
                    .setBody("""<!doctype html><title>$title</title><body style="background:linear-gradient(#108378,#1e3a88);min-height:4000px"><h1>$title</h1></body>""")
            )
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val library = compose.activity.library
            val original = (library.state.value as LibraryState.Ready).data.preferences
            try {
                runBlocking { library.changePreferences { it.withLayout(BrowserLayout.Classic).copy(hideToolbars = true, reduceGlass = false) } }
                open("http://127.0.0.1:${server.port}/dock")
                awaitPage(title)
                val viewport = checkNotNull(pageViewport())
                assertToolbarFloatsOverPage("Browser menu")
                compose.runOnIdle {
                    checkNotNull(findWebView(compose.activity.window.decorView)).scrollTo(0, 900)
                }
                compose.waitUntil(8_000) {
                    compose.onAllNodesWithContentDescription("Expand browser controls").fetchSemanticsNodes().isNotEmpty()
                }
                assertToolbarFloatsOverPage("Expand browser controls")
                compose.waitUntil(8_000) { hasSampledGlass() }
                assertEquals(viewport, pageViewport())
                compose.runOnIdle {
                    val web = checkNotNull(findWebView(compose.activity.window.decorView))
                    web.scrollTo(0, 100_000)
                    assertTrue("The test reached the bottom of the website", !web.canScrollVertically(1))
                }
                compose.onNodeWithContentDescription("Expand browser controls").assertIsDisplayed()
                assertEquals(viewport, pageViewport())
                compose.onNodeWithContentDescription("Expand browser controls").performClick()
                compose.waitUntil(8_000) {
                    compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
                }
                assertEquals(viewport, pageViewport())
                compose.onNodeWithContentDescription("Browser menu").performClick()
                compose.onNodeWithText("Dino Menu").assertIsDisplayed()
                compose.waitUntil(8_000) { hasSampledGlass() }
                assertEquals(viewport, pageViewport())
                runBlocking { library.changePreferences { it.copy(reduceGlass = true) } }
                compose.waitUntil(8_000) { !hasSampledGlass() }
                compose.onNodeWithText("Dino Menu").assertIsDisplayed()
            } finally {
                runBlocking { library.changePreferences { it.withLayout(original.layout).copy(hideToolbars = original.hideToolbars, reduceGlass = original.reduceGlass) } }
            }
        }
    }

    @Test
    fun bottomAndCompactLayoutsKeepThePageBehindTheirToolbars() {
        MockWebServer().use { server ->
            val title = "Dino Bottom Toolbar Fixture"
            server.enqueue(
                MockResponse().setHeader("Content-Type", "text/html; charset=utf-8")
                    .setBody("<!doctype html><title>$title</title><body style='min-height:3000px'>$title</body>")
            )
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val library = compose.activity.library
            val original = (library.state.value as LibraryState.Ready).data.preferences.layout
            try {
                runBlocking { library.changePreferences { it.withLayout(BrowserLayout.Classic) } }
                open("http://127.0.0.1:${server.port}/bottom")
                awaitPage(title)
                val classicViewport = checkNotNull(pageViewport())
                for (layout in listOf(BrowserLayout.Bottom, BrowserLayout.Compact)) {
                    runBlocking { library.changePreferences { it.withLayout(layout) } }
                    assertToolbarFloatsOverPage("Browser menu")
                    val viewport = checkNotNull(pageViewport())
                    assertTrue("$layout should expose the page above the bottom controls too", viewport.second > classicViewport.second)
                    compose.onNodeWithContentDescription("Browser menu").performClick()
                    compose.waitUntil(8_000) { compose.onNodeWithText("Dino Menu").isDisplayed() }
                    assertEquals(viewport, pageViewport())
                    compose.onNodeWithContentDescription("Done").performClick()
                    compose.waitUntil(8_000) { compose.onAllNodesWithText("Dino Menu").fetchSemanticsNodes().isEmpty() }
                    assertEquals(viewport, pageViewport())
                }
            } finally {
                runBlocking { library.changePreferences { it.withLayout(original) } }
            }
        }
    }

    private fun assertToolbarFloatsOverPage(label: String) {
        val controls = compose.onNodeWithContentDescription(label).fetchSemanticsNode().boundsInWindow
        val pageBottom = compose.runOnIdle {
            val view = checkNotNull(findWebView(compose.activity.window.decorView))
            val location = IntArray(2).also(view::getLocationInWindow)
            location[1] + view.height
        }
        val maximumGap = with(compose.density) { 32.dp.toPx() }
        assertTrue("$label should float just above the bottom of the web viewport", pageBottom - controls.bottom in 1f..maximumGap)
    }

    @Test
    fun sheetDismissalAnimatesAndRespectsMotionOff() {
        assumeTrue(android.animation.ValueAnimator.areAnimatorsEnabled())
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences
        try {
            runBlocking { library.changePreferences { it.withLayout(BrowserLayout.Classic).copy(motion = MotionMode.System) } }
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithText("Dino Menu").assertIsDisplayed()
            compose.mainClock.autoAdvance = false
            compose.onNodeWithContentDescription("Done").performClick()
            compose.mainClock.advanceTimeBy(42)
            compose.onNodeWithText("Dino Menu").assertExists()
            compose.mainClock.advanceTimeBy(220)
            compose.onNodeWithText("Dino Menu").assertDoesNotExist()
            compose.mainClock.autoAdvance = true

            runBlocking { library.changePreferences { it.copy(motion = MotionMode.Off) } }
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithText("Dino Menu").assertIsDisplayed()
            compose.mainClock.autoAdvance = false
            compose.onNodeWithContentDescription("Done").performClick()
            compose.mainClock.advanceTimeBy(42)
            compose.onNodeWithText("Dino Menu").assertDoesNotExist()
        } finally {
            compose.mainClock.autoAdvance = true
            runBlocking { library.changePreferences { it.withLayout(original.layout).copy(motion = original.motion) } }
        }
    }

    @Test
    fun closedTabsReleaseWebViewsAfterBrowsingCollections() {
        MockWebServer().use { server ->
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest) = MockResponse()
                    .setHeader("Content-Type", "text/html")
                    .setBody("<title>Memory fixture</title><p>Tab lifecycle</p>")
            }
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val released = ReferenceQueue<WebView>()
            val closed = mutableListOf<WeakReference<WebView>>()
            repeat(8) { cycle ->
                compose.onNodeWithContentDescription("Browser menu").performClick()
                compose.onNodeWithText("New tab").performClick()
                open("http://127.0.0.1:${server.port}/page-$cycle")
                awaitPage("Memory fixture")
                closed += compose.runOnIdle { WeakReference(checkNotNull(findWebView(compose.activity.window.decorView)), released) }
                panelAction("Bookmarks")
                compose.onNodeWithContentDescription("Return to browser").performClick()
                compose.onNode(
                    SemanticsMatcher("open tabs") { node ->
                        node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
                    }
                ).performClick()
                compose.onNodeWithContentDescription("Close Memory fixture").performClick()
                compose.onNodeWithContentDescription("Return to browser").performClick()
                compose.waitForIdle()
            }
            // Poll a queue instead of dereferencing a view immediately before GC.
            // Allow tab animations, renderer cleanup and the main queue to finish.
            val deadline = android.os.SystemClock.elapsedRealtime() + 10_000
            while (closed.isNotEmpty() && android.os.SystemClock.elapsedRealtime() < deadline) {
                Runtime.getRuntime().gc()
                System.runFinalization()
                released.remove(300)?.let { closed.remove(it) }
            }
            assertEquals("Closed WebViews still reachable", 0, closed.size)
            // Rapid closes should leave at most one Undo action, with no backlog.
            if (compose.onAllNodesWithText("Undo").fetchSemanticsNodes().isNotEmpty()) {
                compose.onNodeWithText("Undo").performClick()
                compose.waitForIdle()
            }
            compose.onNodeWithText("Tab closed").assertDoesNotExist()
        }
    }

    @Test
    fun tabMorphsFinishWithoutReplacingTheWebViewAndRespectMotionOff() {
        MockWebServer().use { server ->
            val title = "Dino Tab Motion Fixture"
            server.enqueue(MockResponse().setHeader("Content-Type", "text/html").setBody("<title>$title</title><p>Tab transition fixture</p>"))
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val library = compose.activity.library
            val original = (library.state.value as LibraryState.Ready).data.preferences
            try {
                runBlocking { library.changePreferences { it.withLayout(BrowserLayout.Classic).copy(motion = MotionMode.System, showClock = true) } }
                open("http://127.0.0.1:${server.port}/tab-motion")
                awaitPage(title)
                val web = compose.runOnIdle { checkNotNull(findWebView(compose.activity.window.decorView)) }
                val tabButton = SemanticsMatcher("tab count") { node ->
                    node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
                }
                if (android.animation.ValueAnimator.areAnimatorsEnabled()) {
                    compose.mainClock.autoAdvance = false
                    try {
                        compose.onNode(tabButton).performClick()
                        compose.mainClock.advanceTimeBy(64)
                        compose.onNodeWithTag("tab-morph").assertExists()
                        compose.mainClock.advanceTimeBy(460)
                        compose.onNodeWithTag("tab-morph").assertDoesNotExist()
                        tapTabCard(title)
                        compose.mainClock.advanceTimeBy(64)
                        compose.onNodeWithText("Search tabs").assertDoesNotExist()
                        compose.onNodeWithTag("tab-morph").assertExists()
                        compose.mainClock.advanceTimeBy(460)
                    } finally {
                        compose.mainClock.autoAdvance = true
                    }
                    assertEquals(web, compose.runOnIdle { findWebView(compose.activity.window.decorView) })
                }
                runBlocking { library.changePreferences { it.copy(motion = MotionMode.Off) } }
                compose.waitUntil(8_000) { (library.state.value as LibraryState.Ready).data.preferences.motion == MotionMode.Off }
                compose.onNode(tabButton).performClick()
                compose.onNodeWithText("Search tabs").assertIsDisplayed()
                compose.onNodeWithTag("tab-morph").assertDoesNotExist()
                tapTabCard(title)
                compose.onNodeWithText("Search tabs").assertDoesNotExist()
                assertEquals(web, compose.runOnIdle { findWebView(compose.activity.window.decorView) })
                if (android.animation.ValueAnimator.areAnimatorsEnabled()) {
                    runBlocking { library.changePreferences { it.copy(motion = MotionMode.System) } }
                    compose.waitUntil(8_000) { (library.state.value as LibraryState.Ready).data.preferences.motion == MotionMode.System }
                    compose.onNode(tabButton).performClick()
                    compose.onNodeWithContentDescription("New tab").assertIsDisplayed()
                    compose.mainClock.autoAdvance = false
                    try {
                        compose.onNodeWithContentDescription("New tab").performClick()
                        compose.mainClock.advanceTimeBy(64)
                        compose.onNodeWithTag("tab-morph").assertExists()
                        compose.mainClock.advanceTimeBy(460)
                        compose.onNodeWithTag("tab-morph").assertDoesNotExist()
                        compose.onNodeWithText("Search tabs").assertDoesNotExist()
                    } finally {
                        compose.mainClock.autoAdvance = true
                    }
                }
            } finally {
                runBlocking { library.changePreferences { it.withLayout(original.layout).copy(motion = original.motion, showClock = original.showClock) } }
            }
        }
    }

    private fun hasSampledGlass(): Boolean = compose.onAllNodesWithTag("sampled-glass", useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()

    private fun tapTabCard(title: String) {
        // Tap the title area, clear of the card's close and options buttons.
        compose.onNodeWithText(title).performTouchInput { click(Offset(width * .4f, 22.dp.toPx())) }
    }

    @Test
    fun swipeCardReturnsOrClosesAndCanUndoTheLastTab() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val count = SemanticsMatcher("tab count") { node ->
            node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
        }
        compose.onNode(count).performClick()
        compose.onNodeWithContentDescription("Tab actions").performClick()
        compose.onNodeWithText("Close all").performClick()
        if (compose.onAllNodesWithText("Close tabs").fetchSemanticsNodes().isNotEmpty()) {
            compose.onNodeWithText("Close tabs").performClick()
        }
        compose.onNodeWithText("You’ll find your tabs here").assertIsDisplayed()
        compose.onNodeWithContentDescription("New tab").performClick()
        compose.onNodeWithContentDescription("1 tab").performClick()
        val card = compose.onNodeWithTag("tab-card")
        card.performTouchInput { swipe(center, center + Offset(width * .27f, 0f), 320) }
        card.assertIsDisplayed()
        card.performTouchInput { swipe(Offset(width * .12f, center.y), Offset(width * .91f, center.y), 190) }
        compose.onNodeWithText("You’ll find your tabs here").assertIsDisplayed()
        compose.onNodeWithText("Closed New tab").assertIsDisplayed()
        compose.onNodeWithText("Undo").performClick()
        card.assertIsDisplayed()
        card.performTouchInput { swipe(Offset(width * .9f, center.y), Offset(width * .1f, center.y), 180) }
        compose.onNodeWithText("You’ll find your tabs here").assertIsDisplayed()
        compose.onNodeWithContentDescription("New tab").performClick()
        compose.onNodeWithContentDescription("1 tab").assertIsDisplayed()
    }

    @Test
    fun dinoMenuSearchUpdatesCompactLayoutAndKeepsTabAccess() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences.layout
        try {
            panelAction("Browser layout")
            compose.onNodeWithText("Browser layout").assertIsDisplayed().performClick()
            compose.onNodeWithText("Compact").performClick()
            compose.waitUntil(10_000) { (library.state.value as LibraryState.Ready).data.preferences.layout == BrowserLayout.Compact }
            compose.onNodeWithContentDescription("Return to browser").performClick()
            compose.onNode(
                SemanticsMatcher("Compact tab count") { node ->
                    node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it.endsWith("open tabs") } == true
                }
            ).performClick()
            compose.onNodeWithText("Search tabs").assertIsDisplayed()
            val listView = (library.state.value as LibraryState.Ready).data.preferences.tabList
            for (showList in listOf(!listView, listView)) {
                compose.onNodeWithContentDescription(if (showList) "Show tab list" else "Show tab grid").performClick()
                compose.waitUntil(8_000) { (library.state.value as LibraryState.Ready).data.preferences.tabList == showList }
            }
            compose.onNodeWithContentDescription("Search tabs").performTextReplacement("no such Dino test tab")
            compose.waitUntil(5_000) { compose.onNodeWithText("No matching tabs").isDisplayed() }
            compose.onNodeWithText("No matching tabs").assertIsDisplayed()
            compose.onNodeWithContentDescription("Clear tab search").performClick()
            compose.onNodeWithText("No matching tabs").assertDoesNotExist()
            compose.onNodeWithContentDescription("Tab actions").performClick()
            compose.onNodeWithText("Close all").assertIsDisplayed()
        } finally {
            runBlocking { library.changePreferences { it.withLayout(original) } }
        }
    }

    @Test
    fun notebookSavesBothFieldsAndReopens() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data
        try {
            runBlocking { library.saveNotebook("", emptyList()) }
            compose.onNodeWithContentDescription("Start page").performClick()
            compose.onNodeWithText("Notes").performClick()
            compose.onNodeWithText("Notes on this device").performTextReplacement("A test note")
            compose.onNodeWithText("New task").performTextReplacement("A test task")
            compose.onNodeWithText("Save").performClick()
            compose.waitUntil(8_000) {
                val data = (library.state.value as LibraryState.Ready).data
                data.notes == "A test note" && data.tasks.singleOrNull()?.text == "A test task"
            }
            compose.onNodeWithText("Notes").performClick()
            compose.onNodeWithText("A test task").assertExists()
            compose.onNodeWithText("Cancel").performClick()
        } finally {
            runBlocking { library.saveNotebook(original.notes, original.tasks) }
        }
    }

    @Test
    fun startWallpaperAndTabGroupCanBeChangedInTheBrowser() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences
        try {
            runBlocking { library.changePreferences { it.copy(restoreTabs = true) } }
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithText("New tab").performClick()
            compose.onNodeWithText("Customize").performClick()
            compose.onNodeWithText("Wallpapers").assertDoesNotExist()
            compose.onNodeWithText("Shuffle photos on new tabs").assertDoesNotExist()
            compose.onNodeWithText("Show privacy activity").assertIsDisplayed()
            compose.onNodeWithText("Done").performClick()
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithText("Group this tab").performClick()
            compose.onNode(hasSetTextAction() and hasAnyAncestor(isDialog())).performTextReplacement("Dino QA Research")
            compose.onNodeWithText("Save group").performClick()
            compose.onNodeWithText("Dino QA Research").assertIsDisplayed()
            compose.waitUntil(8_000) {
                (library.state.value as LibraryState.Ready).data.session?.tabs?.any { it.group == "Dino QA Research" } == true
            }
        } finally {
            runBlocking { library.changePreferences { it.copy(wallpaper = original.wallpaper, shufflePhotos = original.shufflePhotos, restoreTabs = original.restoreTabs) } }
        }
    }

    @Test
    fun settingsSearchAndAppearanceShowTheSameGlassControl() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        open("dino://settings")
        compose.onNodeWithText("Appearance").performScrollTo().performClick()
        compose.onNodeWithTag("glass-intensity-slider").assertIsDisplayed()
        compose.onNodeWithText("Search settings").performClick()
        compose.onNode(hasSetTextAction()).performTextReplacement("glass intensity")
        compose.onNodeWithTag("glass-intensity-slider").assertIsDisplayed()
        compose.onNodeWithContentDescription("Clear search").performClick()
        compose.onNodeWithTag("glass-intensity-slider").assertDoesNotExist()
        compose.onNodeWithContentDescription("Back to settings").performClick()
        compose.onNodeWithTag("glass-intensity-slider").assertIsDisplayed()
    }

    @Test
    fun glassAdjustmentSavesFromSettingsAndRestoresOnReopen() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences.glassIntensity
        val target = if (original == 82) 26 else 82
        try {
            open("dino://settings/appearance/glass-intensity")
            compose.onNode(hasScrollAction()).performScrollToNode(
                SemanticsMatcher.expectValue(SemanticsProperties.TestTag, "glass-intensity-slider")
            )
            compose.onNodeWithTag("glass-intensity-slider").performSemanticsAction(SemanticsActions.SetProgress) { set ->
                check(set(target.toFloat()))
            }
            compose.waitUntil(8_000) {
                (library.state.value as LibraryState.Ready).data.preferences.glassIntensity == target
            }
            compose.onNodeWithText("Glass preview · $target%").assertIsDisplayed()
            compose.onNodeWithContentDescription("Return to browser").performClick()
            open("dino://settings/appearance/glass-intensity")
            compose.onNode(hasScrollAction()).performScrollToNode(hasText("Glass preview · $target%"))
            compose.onNodeWithText("Glass preview · $target%").assertIsDisplayed()
        } finally {
            runBlocking { library.changePreferences { it.copy(glassIntensity = original) } }
        }
    }

    @Test
    fun predictiveBackCancelsThenCommitsOnePage() {
        MockWebServer().use { server ->
            val id = UUID.randomUUID().toString().take(8)
            val first = "First $id"
            val second = "Second $id"
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val title = if (request.path == "/first") first else second
                    return MockResponse().setHeader("Content-Type", "text/html").setBody("<title>$title</title>$title")
                }
            }
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) {
                compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
            }
            val base = "http://127.0.0.1:" + server.port
            open("$base/first")
            awaitPage(first)
            open("$base/second")
            awaitPage(second)
            val viewport = pageViewport()
            val dispatcher = compose.activity.onBackPressedDispatcher
            for (edge in listOf(BackEventCompat.EDGE_LEFT, BackEventCompat.EDGE_RIGHT)) {
                compose.runOnIdle { dispatcher.dispatchOnBackStarted(BackEventCompat(0f, 440f, 0f, edge)) }
                for (progress in listOf(.2f, .48f, .85f)) {
                    compose.runOnIdle { dispatcher.dispatchOnBackProgressed(BackEventCompat(230f * progress, 440f, progress, edge)) }
                }
                assertEquals(viewport, pageViewport())
                if (edge == BackEventCompat.EDGE_LEFT) {
                    compose.runOnIdle { dispatcher.dispatchOnBackCancelled() }
                    compose.waitForIdle()
                    awaitPage(second)
                } else {
                    compose.runOnIdle { dispatcher.onBackPressed() }
                    awaitPage(first)
                }
            }
        }
    }

    private fun panelAction(label: String, search: String = label) {
        val viewport = pageViewport()
        compose.onNodeWithContentDescription("Browser menu").performClick()
        compose.onNodeWithContentDescription("Search commands").performClick()
        compose.onNode(hasSetTextAction()).performTextReplacement(search)
        if (viewport != null) assertEquals(viewport, pageViewport())
        compose.onNode(hasText(label) and !hasSetTextAction()).performClick()
    }

    private fun pageViewport(): Pair<Int, Int>? = compose.runOnIdle {
        findWebView(compose.activity.window.decorView)?.let { it.width to it.height }
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view !is ViewGroup) return null
        for (i in 0 until view.childCount) {
            findWebView(view.getChildAt(i))?.let { return it }
        }
        return null
    }

    private fun withNavigationPage(check: (String, String) -> Unit) {
        MockWebServer().use { server ->
            val title = "Navigation " + UUID.randomUUID().toString().take(8)
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest) = MockResponse().setHeader("Content-Type", "text/html").setBody("<title>" + (if (request.path == "/new") "Incoming" else title) + "</title>Fixture")
            }
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            val url = "http://127.0.0.1:${server.port}/"
            compose.waitUntil(15_000) { compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty() }
            open(url)
            awaitPage(title)
            check(url, title)
        }
    }

    @Test
    fun keyboardNewTabAndCloseWorkFromHomeWithoutAutoRepeat() {
        val count = Regex("([0-9]+) tabs?")
        fun tabCount(): Int? = compose.onAllNodes(
            SemanticsMatcher("tab count") { node ->
                node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { count.matches(it) } == true
            }
        ).fetchSemanticsNodes().firstOrNull()?.config?.get(SemanticsProperties.ContentDescription)
            ?.firstOrNull { count.matches(it) }?.substringBefore(' ')?.toIntOrNull()

        fun shortcut(code: Int) {
            // Send through Android's input pipeline so the unfocused view gets unhandled keys.
            val input = InstrumentationRegistry.getInstrumentation()
            val now = android.os.SystemClock.uptimeMillis()
            for (repeat in 0..2) {
                val action = if (repeat == 2) KeyEvent.ACTION_UP else KeyEvent.ACTION_DOWN
                input.sendKeySync(KeyEvent(now, now, action, code, repeat % 2, KeyEvent.META_CTRL_ON))
            }
        }
        compose.waitUntil(15_000) { tabCount() != null }
        compose.onNodeWithContentDescription("Browser menu").performClick()
        compose.onNodeWithText("New tab").performClick()
        compose.onNodeWithText("Customize").assertIsDisplayed()
        val start = checkNotNull(tabCount())
        shortcut(KeyEvent.KEYCODE_T)
        compose.waitUntil(5_000) { tabCount() == start + 1 }
        shortcut(KeyEvent.KEYCODE_W)
        compose.waitUntil(5_000) { tabCount() == start }
    }

    @Test
    fun reloadRequestsOneFreshDocumentAndReturnsHome() {
        MockWebServer().use { server ->
            val loads = java.util.concurrent.atomic.AtomicInteger()
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    if (request.path != "/article") return MockResponse().setResponseCode(204)
                    return MockResponse().setHeader("Content-Type", "text/html").setHeader("Cache-Control", "no-store")
                        .setBody("<title>Article " + loads.incrementAndGet() + "</title>Page")
                }
            }
            server.start(InetAddress.getByName("127.0.0.1"), 0)
            compose.waitUntil(15_000) { compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty() }
            open("http://127.0.0.1:${server.port}/article")
            awaitPage("Article 1")
            compose.onNodeWithContentDescription("Reload Article 1").performClick()
            awaitPage("Article 2")
            assertEquals(2, loads.get())
            compose.onNodeWithContentDescription("Start page").performClick()
            compose.onNodeWithText("Customize").assertIsDisplayed()
        }
    }

    @Test
    fun homeTitleAfterRecreation() = withNavigationPage { _, title ->
        val repo = compose.activity.library
        val restore = (repo.state.value as LibraryState.Ready).data.preferences.restoreTabs
        try {
            runBlocking { repo.changePreferences { it.copy(restoreTabs = true) } }
            compose.onNodeWithContentDescription("Start page").performClick()
            compose.waitUntil(10_000) {
                val session = (repo.state.value as LibraryState.Ready).data.session
                session?.tabs?.any { it.id == session.active && it.url == null && it.title.isEmpty() } == true
            }
            compose.activityRule.scenario.recreate()
            val count = SemanticsMatcher("tab count") { node ->
                node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
            }
            compose.waitUntil(20_000) { compose.onAllNodes(count).fetchSemanticsNodes().isNotEmpty() }
            compose.onNode(count).performClick()
            compose.waitUntil(10_000) { compose.onAllNodesWithTag("tab-card").fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithText(title).assertDoesNotExist()
            compose.onNode(hasText("Start page") and isSelected()).assertExists()
        } finally {
            runBlocking { compose.activity.library.changePreferences { it.copy(restoreTabs = restore) } }
        }
    }

    @Test
    fun recentlyClosedReopensAChosenPageFromAnEmptyBoard() = withNavigationPage { _, title ->
        val count = SemanticsMatcher("tab count") { node ->
            node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
        }
        compose.onNode(count).performClick()
        compose.onNodeWithContentDescription("Tab actions").performClick()
        compose.onNodeWithText("Close all").performClick()
        if (compose.onAllNodesWithText("Close tabs").fetchSemanticsNodes().isNotEmpty()) {
            compose.onNodeWithText("Close tabs").performClick()
        }
        compose.onNodeWithText("You’ll find your tabs here").assertIsDisplayed()
        compose.onNodeWithContentDescription("Tab actions").performClick()
        compose.onNodeWithText("Recently closed").performClick()
        compose.onNodeWithText(title).performClick()
        awaitPage(title)
        compose.onNodeWithContentDescription("1 tab").assertIsDisplayed()
    }

    @Test
    fun openingExternalLinkEndsOldEdit() = withNavigationPage { url, _ ->
        val activity = compose.activity
        compose.onNode(SemanticsMatcher("address pill") { it.config.getOrNull(SemanticsActions.OnClick)?.label == "Edit address" }).performClick()
        compose.onNode(hasSetTextAction()).performTextReplacement("unfinished query")
        val launchIntent = activity.intent
        try {
            compose.runOnIdle {
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url + "new"), activity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP))
            }
            awaitPage("Incoming")
            compose.onNodeWithText("unfinished query").assertDoesNotExist()
            compose.onNode(hasSetTextAction()).assertDoesNotExist()
        } finally {
            // ActivityScenario identifies the activity by its launch intent during teardown.
            compose.runOnIdle { activity.intent = launchIntent }
        }
    }

    private fun open(url: String) {
        compose.onNode(
            SemanticsMatcher("address pill") { node ->
                node.config.getOrNull(SemanticsActions.OnClick)?.label == "Edit address"
            }
        ).performClick()
        compose.onNode(hasSetTextAction()).performTextReplacement(url)
        compose.onNodeWithContentDescription("Go").performClick()
    }

    private fun awaitPage(title: String) {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Reload " + title).fetchSemanticsNodes().isNotEmpty()
        }
    }
}
