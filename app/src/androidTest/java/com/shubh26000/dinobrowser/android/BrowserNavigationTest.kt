package com.shubh26000.dinobrowser.android

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.net.InetAddress
import java.util.UUID
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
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
            compose.onNodeWithText("1 tab").assertIsDisplayed()
            open(base + "/first")
            awaitPage(firstPage)
            compose.onNodeWithContentDescription("Bookmark page").performClick()
            compose.waitUntil(10_000) {
                compose.onAllNodesWithContentDescription("Remove bookmark").fetchSemanticsNodes().isNotEmpty()
            }
            open(base + "/second")
            awaitPage(secondPage)
            compose.onNodeWithContentDescription("Back").performClick()
            awaitPage(firstPage)
            compose.onNodeWithContentDescription("Forward").performClick()
            awaitPage(secondPage)
            compose.onNodeWithContentDescription("Browser menu").performClick()
            compose.onNodeWithText("Bookmarks").performClick()
            compose.onNodeWithText(firstPage).assertIsDisplayed().performClick()
            awaitPage(firstPage)
            compose.onNodeWithContentDescription("Remove bookmark").performClick()
        }
    }

    private fun open(url: String) {
        val landing = compose.onAllNodesWithText("Search or enter address").fetchSemanticsNodes().isNotEmpty()
        compose.onNodeWithText(if (landing) "Search or enter address" else "127.0.0.1").performClick()
        compose.onNode(hasSetTextAction()).performTextReplacement(url)
        compose.onNodeWithContentDescription("Go").performClick()
    }

    private fun awaitPage(title: String) {
        compose.waitUntil(15_000) {
            compose.onAllNodesWithContentDescription("Reload " + title).fetchSemanticsNodes().isNotEmpty()
        }
    }
}
