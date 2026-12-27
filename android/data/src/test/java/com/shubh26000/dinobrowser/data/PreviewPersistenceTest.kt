package com.shubh26000.dinobrowser.data

import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Test

class PreviewPersistenceTest {
    @Test fun roundTripsLocalProfileOptionsAndTransferMetadata() {
        val row = FileTransfer(UUID.randomUUID().toString(), "https://example.org/file", "file", "\"etag\"", 1200)
        val prefs = Preferences(
            managedDownloads = true,
            wallpaper = StartWallpaper.Custom,
            photoRevision = UUID.randomUUID().toString(),
            extensions = listOf(SiteExtension("Blue", "https://example.org", "p { color:blue }", "", false)),
            networkFilters = listOf("||example.org/banner/")
        )
        val source = BrowserData(preferences = prefs, transfers = listOf(row))
        val restored = BrowserDataCodec.decode(BrowserDataCodec.encode(source))
        assertEquals(source.transfers, restored.transfers)
        assertEquals(prefs, restored.preferences)
    }
}
