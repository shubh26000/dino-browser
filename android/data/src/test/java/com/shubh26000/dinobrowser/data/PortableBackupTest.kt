package com.shubh26000.dinobrowser.data

import javax.crypto.AEADBadTagException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class PortableBackupTest {
    @Test
    fun readsDesktopBookmarksAndRejectsThemAsFullBackups() {
        val file = java.util.Base64.getDecoder().decode("RElOT0xJTksx+R4xK001sTd1kMUYUIaCOUyiNoAlANxZ2Ju+iGf3FGmAVieLYDLxwGZ5/RSs7W7e/pCa9k1nK1PbsZYwW/r+Ye5Sexv0Iu0ItfBu7burhNWoHeUfIblNKixjwA==")
        val pass = "test-only-2026".toCharArray()
        val plain = """[{"url":"https://example.org/","title":"Dino"}]""".toByteArray()
        assertArrayEquals(plain, PortableBackup.decrypt(file, pass, bookmarksOnly = true))
        assertThrows(IllegalArgumentException::class.java) { PortableBackup.decrypt(file, pass) }
    }

    @Test
    fun portableBackupRoundTripsAndRejectsTampering() {
        val secret = "correct horse battery staple".toCharArray()
        val data = BrowserDataCodec.encode(BrowserData(bookmarks = listOf(Bookmark("id", "https://example.com/", "Example"))))
        val file = PortableBackup.encrypt(data, secret)
        assertArrayEquals(data, PortableBackup.decrypt(file, secret))
        val another = PortableBackup.encrypt(data, secret)
        assertNotEquals(file.encodeHex(), another.encodeHex())
        assertThrows(AEADBadTagException::class.java) { PortableBackup.decrypt(file, "incorrect password".toCharArray()) }
        file[file.lastIndex] = (file.last().toInt() xor 1).toByte()
        assertThrows(AEADBadTagException::class.java) { PortableBackup.decrypt(file, secret) }
    }

    private fun ByteArray.encodeHex() = joinToString("") { "%02x".format(it.toInt() and 255) }
}
