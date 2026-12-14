package com.shubh26000.dinobrowser.android

import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.data.ToolbarSlot
import java.net.InetAddress
import java.util.UUID
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class BrowserNavigationTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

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
            compose.onNodeWithText(firstPage).assertIsDisplayed().performClick()
            awaitPage(firstPage)
            panelAction("Remove bookmark")
        }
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
                library.changePreferences { it.withLayout(BrowserLayout.Classic).copy(toolbar = ToolbarSlot.default, tiles = PanelTile.default) }
            }
            compose.onNodeWithContentDescription("Start page").performClick()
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
        } finally {
            runBlocking { library.changePreferences { it.withLayout(original.layout).copy(toolbar = original.toolbar, tiles = original.tiles) } }
        }
    }

    @Test
    fun bottomDockCompactsOnScrollAndCanBeExpanded() {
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
                val expandedHeight = checkNotNull(pageViewport()).second
                compose.runOnIdle {
                    checkNotNull(findWebView(compose.activity.window.decorView)).scrollTo(0, 900)
                }
                compose.waitUntil(8_000) {
                    compose.onAllNodesWithContentDescription("Expand browser controls").fetchSemanticsNodes().isNotEmpty()
                }
                compose.waitUntil(8_000) { (pageViewport()?.second ?: 0) > expandedHeight }
                compose.waitUntil(8_000) { hasSampledGlass() }
                compose.onNodeWithContentDescription("Expand browser controls").performClick()
                compose.waitUntil(8_000) {
                    compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
                }
                val viewport = pageViewport()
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
                runBlocking { library.changePreferences { it.withLayout(BrowserLayout.Classic).copy(motion = MotionMode.System) } }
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
                runBlocking { library.changePreferences { it.withLayout(original.layout).copy(motion = original.motion) } }
            }
        }
    }

    private fun hasSampledGlass(): Boolean = compose.onAllNodesWithTag("sampled-glass", useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()

    private fun tapTabCard(title: String) {
        // Tap the title area, clear of the card's close and options buttons.
        compose.onNodeWithText(title).performTouchInput { click(Offset(width * .4f, 22.dp.toPx())) }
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
            compose.onNodeWithContentDescription("Search tabs").performTextReplacement("no such Dino test tab")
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
            compose.onNode(hasScrollAction() and hasAnyAncestor(isDialog())).performScrollToNode(hasText("Aurora Lake"))
            compose.onNodeWithText("Aurora Lake").assertIsDisplayed().performClick()
            compose.waitUntil(8_000) {
                (library.state.value as LibraryState.Ready).data.preferences.wallpaper == StartWallpaper.Aurora
            }
            compose.onNodeWithText("Start page").performClick()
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
            runBlocking { library.changePreferences { it.copy(wallpaper = original.wallpaper, restoreTabs = original.restoreTabs) } }
        }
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
