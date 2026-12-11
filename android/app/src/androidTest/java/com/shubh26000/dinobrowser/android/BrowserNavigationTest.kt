package com.shubh26000.dinobrowser.android

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.StartWallpaper
import java.net.InetAddress
import java.util.UUID
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Assert.assertEquals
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
            panelAction("Bookmark page")
            compose.waitUntil(10_000) {
                compose.activity.library.state.value.let { value ->
                    (value as? LibraryState.Ready)?.data?.bookmarks?.any { it.title == firstPage } == true
                }
            }
            open(base + "/second")
            awaitPage(secondPage)
            compose.onNodeWithContentDescription("Back").performClick()
            awaitPage(firstPage)
            compose.onNodeWithContentDescription("Forward").performClick()
            awaitPage(secondPage)
            panelAction("Bookmarks")
            compose.onNodeWithText(firstPage).assertIsDisplayed().performClick()
            awaitPage(firstPage)
            panelAction("Remove bookmark")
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
    fun startWallpaperAndTabGroupCanBeChangedInTheBrowser() {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Browser menu").fetchSemanticsNodes().isNotEmpty()
        }
        val library = compose.activity.library
        val original = (library.state.value as LibraryState.Ready).data.preferences
        try {
            runBlocking { library.changePreferences { it.copy(restoreTabs = true) } }
            compose.onNodeWithContentDescription("New tab").performClick()
            compose.onNodeWithText("Customize").performClick()
            compose.onNodeWithText("Alpine Lake").assertIsDisplayed().performClick()
            compose.waitUntil(8_000) {
                (library.state.value as LibraryState.Ready).data.preferences.wallpaper == StartWallpaper.AlpineLake
            }
            compose.onNodeWithText("Done").performClick()
            compose.onNode(
                SemanticsMatcher("tab count") { node ->
                    node.config.getOrNull(SemanticsProperties.ContentDescription)
                        ?.any { it.matches(Regex("[0-9]+ tabs?")) } == true
                }
            ).performClick()
            compose.onAllNodesWithText("Group")[0].performClick()
            compose.onNode(hasSetTextAction()).performTextReplacement("Dino QA Research")
            compose.onNodeWithText("Save group").performClick()
            compose.onNodeWithText("Dino QA Research").assertIsDisplayed()
            compose.waitUntil(8_000) {
                (library.state.value as LibraryState.Ready).data.session?.tabs?.any { it.group == "Dino QA Research" } == true
            }
        } finally {
            runBlocking { library.changePreferences { it.copy(wallpaper = original.wallpaper, restoreTabs = original.restoreTabs) } }
        }
    }

    private fun panelAction(label: String, search: String = label) {
        val viewport = pageViewport()
        compose.onNodeWithContentDescription("Browser menu").performClick()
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
