package com.shubh26000.dinobrowser.browser

import com.shubh26000.dinobrowser.data.SearchEngine
import org.junit.Assert.assertEquals
import org.junit.Test

class NavigationTest {
    @Test
    fun scopedCommandsAndPortablePresets() {
        assertEquals("tabs" to "Android", localScope("@Tabs Android"))
        assertEquals(null, localScope("@tabs.example"))
        assertEquals(Destination.Web("https://github.com/search?q=blue%20%26%20green"), Navigation.resolve("@github blue & green", SearchEngine.Google))
        val portable = """{"version":1,"presets":{"Desktop mix":[-6,-5,-3,-2,0,2,3,2,-1,-3]}}"""
        assertEquals(listOf(-6, -5, -3, -2, 0, 2, 3, 2, -1, -3), decodePresets(portable)["Desktop mix"])
    }

    @Test
    fun downloadRiskAndGestureReset() {
        assertEquals(true, riskyFile("photo.jpg.APK", null))
        assertEquals(true, riskyFile("photo\u202ejpg", null))
        assertEquals(true, riskyFile("download", "application/vnd.android.package-archive"))
        assertEquals(false, riskyFile("notes.pdf", "application/pdf"))
        val sweep = PageSweep()
        sweep.follow(2f, 42f, false)
        assertEquals(1f, sweep.progress)
        assertEquals(false, sweep.left)
        sweep.release()
        assertEquals(0f, sweep.progress)
    }

    @Test
    fun preservesWindowsNavigationVectors() {
        val expected = listOf(
            Triple("example.com/docs", SearchEngine.Google, "https://example.com/docs"),
            Triple("https://example.org/a file.pdf", SearchEngine.Google, "https://example.org/a%20file.pdf"),
            Triple("example.org/?q=two words", SearchEngine.Google, "https://example.org/?q=two%20words"),
            Triple("example.org two words", SearchEngine.Google, "https://www.google.com/search?q=example.org%20two%20words"),
            Triple("site:example.org dino", SearchEngine.Google, "https://www.google.com/search?q=site%3Aexample.org%20dino"),
            Triple("10/2", SearchEngine.Google, "https://www.google.com/search?q=10%2F2"),
            Triple("http://localhost:8000", SearchEngine.Google, "http://localhost:8000/"),
            Triple("localhost:8000", SearchEngine.Google, "https://localhost:8000/"),
            Triple("student management", SearchEngine.Google, "https://www.google.com/search?q=student%20management"),
            Triple("", SearchEngine.Google, "https://www.google.com"),
            Triple("weather", SearchEngine.Bing, "https://www.bing.com/search?q=weather"),
            Triple("", SearchEngine.DuckDuckGo, "https://duckduckgo.com"),
            Triple("find \uD83D", SearchEngine.Bing, "https://www.bing.com/search?q=find%20%EF%BF%BD"),
            Triple("\uDC00", SearchEngine.Google, "https://www.google.com/search?q=%EF%BF%BD"),
            Triple("find 🦖", SearchEngine.Google, "https://www.google.com/search?q=find%20%F0%9F%A6%96"),
            Triple("[::1]:8080", SearchEngine.Google, "https://[::1]:8080/"),
            Triple("bücher.de:8443", SearchEngine.Google, "https://xn--bcher-kva.de:8443/"),
            Triple("192.0.2.1:9000", SearchEngine.Google, "https://192.0.2.1:9000/")
        )
        expected.forEach { (input, engine, address) -> assertEquals(Destination.Web(address), Navigation.resolve(input, engine)) }
    }

    @Test
    fun internalActionsAndUnsafeSchemesStayOutOfWebView() {
        assertEquals(Destination.Internal(BrowserPage.Settings), Navigation.resolve("dino://settings", SearchEngine.Google))
        assertEquals(Destination.Home, Navigation.resolve("dino://start", SearchEngine.Google))
        listOf("file:///C:/Windows/win.ini", "javascript:alert(1)", "intent://example.com", "data:text/html,abc")
            .forEach { assertEquals(Destination.Blocked, Navigation.resolve(it, SearchEngine.Google)) }
    }
}
