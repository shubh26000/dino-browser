package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.app.DownloadManager
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.webkit.URLUtilCompat
import com.shubh26000.dinobrowser.data.isWebAddress
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

internal data class Download(val id: Long, val title: String, val status: Int, val bytes: Long, val total: Long)
internal fun riskyFile(name: String, mime: String?): Boolean {
    val parts = name.trimEnd(' ', '.').lowercase().split('.').drop(1)
    return parts.any { it.trim() in setOf("apk", "apks", "xapk", "exe", "msi", "cmd", "bat", "ps1", "jar", "scr", "vbs", "dmg", "pkg", "iso", "img", "cpl", "wsh", "wsf", "msix", "appimage", "rpm", "deb", "js", "sh", "lnk", "desktop", "url") } ||
        name.any { it in '\u200b'..'\u200f' || it in '\u202a'..'\u202e' || it in '\u2066'..'\u2069' } ||
        mime?.substringBefore(';')?.trim()?.lowercase() in setOf("application/vnd.android.package-archive", "application/x-msdownload", "application/java-archive")
}

internal data class BrowserDownload(val url: String, val disposition: String?, val mime: String?, val privateHeaders: DownloadHeaders?) {
    val name get() = URLUtilCompat.guessFileName(url, disposition, mime).map { if (it == '/' || it == '\\' || it.isISOControl()) '_' else it }.joinToString("").trim().trim('.').take(110).ifBlank { "download" }
}
internal data class DownloadHeaders(val cookie: String, val agent: String?)

internal fun sameDownloadOrigin(from: String?, to: String): Boolean {
    val page = from?.toHttpUrlOrNull() ?: return false
    val download = to.toHttpUrlOrNull() ?: return false
    return page.scheme == download.scheme && page.host == download.host && page.port == download.port
}

internal class PageActions(private val context: Context) {
    private val downloads = context.getSystemService(DownloadManager::class.java)
    private val authenticatedDownloads = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(15, TimeUnit.SECONDS).readTimeout(45, TimeUnit.SECONDS).build()

    suspend fun saveAuthenticated(download: BrowserDownload, target: Uri) = withContext(Dispatchers.IO) {
        val headers = requireNotNull(download.privateHeaders)
        val parsed = download.url.toHttpUrlOrNull() ?: error("Invalid download address.")
        var next = parsed
        repeat(5) {
            require(sameDownloadOrigin(download.url, next.toString())) { "The signed-in download redirected to a different origin." }
            val request = Request.Builder().url(next).header("Cookie", if (it == 0) headers.cookie else CookieManager.getInstance().getCookie(next.toString()).orEmpty())
            headers.agent?.let { agent -> request.header("User-Agent", agent) }
            authenticatedDownloads.newCall(request.build()).execute().use { response ->
                if (response.isRedirect) {
                    next = next.resolve(response.header("Location").orEmpty()) ?: error("Invalid download redirect.")
                } else {
                    require(response.isSuccessful) { "Download returned HTTP ${response.code}." }
                    val body = requireNotNull(response.body) { "The download response was empty." }
                    context.contentResolver.openOutputStream(target, "wt")?.use { output -> body.byteStream().copyTo(output) }
                        ?: error("Could not open the selected download file.")
                    return@withContext
                }
            }
        }
        error("The download redirected too many times.")
    }

    fun startDownload(url: String, disposition: String?, mime: String?, notifyComplete: Boolean = true) {
        require(isWebAddress(url)) { "Only web-address downloads are supported by this build." }
        val title = BrowserDownload(url, disposition, mime, null).name
        val name = System.currentTimeMillis().toString() + "-" + title
        val request = DownloadManager.Request(Uri.parse(url))
            .setTitle(title)
            .setNotificationVisibility(if (notifyComplete) DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED else DownloadManager.Request.VISIBILITY_VISIBLE)
        if (Build.VERSION.SDK_INT >= 29) {
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
        } else {
            request.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, name)
        }
        downloads.enqueue(request)
    }

    suspend fun downloads(): List<Download> = withContext(Dispatchers.IO) {
        downloads.query(DownloadManager.Query()).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    add(
                        Download(
                            cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_ID)),
                            cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TITLE)).orEmpty(),
                            cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)),
                            cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)),
                            cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                        )
                    )
                }
            }
        }
    }

    fun deleteDownload(id: Long) {
        downloads.remove(id)
    }

    fun openDownload(id: Long) {
        val uri = downloads.getUriForDownloadedFile(id) ?: throw IOException("The download has not finished.")
        context.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, downloads.getMimeTypeForDownloadedFile(id) ?: "application/octet-stream")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        )
    }

    fun shareDownload(id: Long) {
        val uri = downloads.getUriForDownloadedFile(id) ?: throw IOException("The download has not finished.")
        val share = Intent(Intent.ACTION_SEND).apply {
            type = downloads.getMimeTypeForDownloadedFile(id) ?: "application/octet-stream"
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri("Dino download", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(share, "Share download"))
    }

    fun share(url: String) {
        val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url)
        context.startActivity(Intent.createChooser(intent, "Share page"))
    }

    fun print(web: WebView, title: String) {
        val printer = context.getSystemService(PrintManager::class.java)
        printer.print(title, web.createPrintDocumentAdapter(title), PrintAttributes.Builder().build())
    }

    fun pinShortcut(activity: Activity, url: String, title: String) {
        val launcher = activity.getSystemService(ShortcutManager::class.java)
        require(launcher.isRequestPinShortcutSupported) { "This launcher cannot pin web shortcuts." }
        val landing = Intent(Intent.ACTION_VIEW, Uri.parse(url), activity, activity.javaClass)
        val shortcut = ShortcutInfo.Builder(activity, UUID.randomUUID().toString())
            .setShortLabel(title.take(36).ifBlank { "Dino page" })
            .setIcon(Icon.createWithResource(activity, activity.applicationInfo.icon))
            .setIntent(landing)
            .build()
        check(launcher.requestPinShortcut(shortcut, null)) { "The launcher declined the shortcut." }
    }

    suspend fun saveArchive(view: WebView, target: Uri) {
        val temp = File(context.cacheDir, "archive-" + UUID.randomUUID() + ".mht")
        try {
            val saved = suspendCancellableCoroutine { continuation ->
                view.saveWebArchive(temp.path, false) { result -> continuation.resume(result != null) }
            }
            if (!saved) throw IOException("This page could not be saved.")
            withContext(Dispatchers.IO) {
                val output = context.contentResolver.openOutputStream(target, "wt")
                    ?: throw IOException("The destination could not be opened.")
                output.use { dest -> temp.inputStream().use { it.copyTo(dest) } }
            }
        } finally {
            temp.delete()
        }
    }

    suspend fun source(url: String, userAgent: String?): String {
        require(isWebAddress(url))
        val cookies = CookieManager.getInstance().getCookie(url)
        return withContext(Dispatchers.IO) {
            val request = Request.Builder().url(url).apply {
                if (!cookies.isNullOrBlank()) header("Cookie", cookies)
                if (!userAgent.isNullOrBlank()) header("User-Agent", userAgent)
            }.build()
            sourceClient.newCall(request).execute().use { response ->
                if (response.isRedirect) throw IOException("Open the redirected page before viewing its source.")
                val body = response.body ?: throw IOException("The website returned an empty response.")
                val source = body.source()
                val tooLong = source.request(MAX_SOURCE_BYTES + 1)
                source.readUtf8(minOf(source.buffer.size, MAX_SOURCE_BYTES)) +
                    if (tooLong) "\n\n[Source truncated at 1 MiB]" else ""
            }
        }
    }

    private companion object {
        const val MAX_SOURCE_BYTES = 1024L * 1024
        val sourceClient = OkHttpClient.Builder()
            .followRedirects(false)
            .followSslRedirects(false)
            .callTimeout(20, TimeUnit.SECONDS)
            .build()
    }
}
