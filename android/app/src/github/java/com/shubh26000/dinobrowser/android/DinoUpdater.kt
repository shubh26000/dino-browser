package com.shubh26000.dinobrowser.android

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Parcelable
import androidx.core.content.edit
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import java.io.InputStream
import java.net.URL
import java.security.MessageDigest
import javax.inject.Inject
import javax.inject.Singleton
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

internal data class AndroidRelease(val versionCode: Long, val version: String, val name: String, val sha256: String, val size: Long, val minSdk: Int) {
    companion object {
        fun parse(json: JSONObject): AndroidRelease {
            val version = json.getString("version")
            val name = json.getString("apk")
            val hash = json.getString("sha256").lowercase()
            val size = json.getLong("size")
            val code = json.getLong("versionCode")
            val api = json.getInt("minSdk")
            require(version.matches(Regex("[0-9]+[.][0-9]+[.][0-9]+")) && code in 1..Int.MAX_VALUE)
            require(name.matches(Regex("[a-zA-Z0-9._-]+[.]apk")) && name.length <= 120)
            require(hash.matches(Regex("[0-9a-f]{64}")) && size in 1..MAX_APK_BYTES && api >= 26)
            return AndroidRelease(code, version, name, hash, size, api)
        }
    }
}

internal const val MAX_APK_BYTES = 320L * 1024L * 1024L

internal sealed interface UpdateState {
    data object Idle : UpdateState
    data object Checking : UpdateState
    data object Current : UpdateState
    data object NoRelease : UpdateState
    data object Installing : UpdateState
    data object Blocked : UpdateState
    data class Available(val release: AndroidRelease, val asset: URL) : UpdateState
    data class Progress(val percent: Int) : UpdateState
    data class Ready(val version: String, val code: Long, val checkError: String? = null) : UpdateState
    data class Failed(val message: String) : UpdateState
}

internal fun retainedUpdate(ready: UpdateState.Ready?, installed: Long, remote: Long, blocked: Long): UpdateState? = when {
    ready == null && blocked > installed && remote <= installed -> UpdateState.Blocked
    remote <= (ready?.code ?: installed) -> ready ?: UpdateState.Current
    remote == blocked -> ready ?: UpdateState.Blocked
    else -> null
}

// External links can start several activities. They must share the install
// session, the file lock and the terminal result from PackageInstaller.
@EntryPoint
@InstallIn(SingletonComponent::class)
internal interface UpdaterEntryPoint {
    fun updater(): DinoUpdater
}

internal fun appUpdater(context: Context): DinoUpdater = EntryPointAccessors.fromApplication(context.applicationContext, UpdaterEntryPoint::class.java).updater()

@Singleton
internal class DinoUpdater(private val context: Context, private val lookup: (() -> JSONObject?)?) {
    @Inject
    constructor(@ApplicationContext context: Context) : this(context, null)

    private val store = context.getSharedPreferences("android-updater", 0)
    private val directory = File(context.noBackupFilesDir, "android-updates").apply { mkdirs() }
    private val downloaded = File(directory, "candidate.apk")
    private val mutex = Mutex()
    private val _state = MutableStateFlow<UpdateState>(UpdateState.Idle)
    val state = _state.asStateFlow()
    val installed: PackageInfo get() = context.packageManager.getPackageInfo(context.packageName, signerFlag)
    private val current: Long get() = versionCode(installed)

    private fun blockedPending(): UpdateState? = UpdateState.Blocked.takeIf { store.getLong("blockedVersion", -1) > current }

    suspend fun restore() = exclusive {
        if (_state.value != UpdateState.Installing) _state.value = staged() ?: blockedPending() ?: UpdateState.Idle
    }

    private fun staged(): UpdateState.Ready? {
        if (downloaded.isFile) {
            val verified = runCatching { validate(downloaded) }.getOrNull()
            if (verified != null) {
                return UpdateState.Ready(verified.versionName.orEmpty(), versionCode(verified))
            } else {
                downloaded.delete()
            }
        }
        return null
    }

    suspend fun retry() = exclusive {
        val ready = staged()
        if (ready != null) {
            _state.value = ready
        } else {
            refresh(false)
        }
    }

    suspend fun check(downloadAutomatically: Boolean = false) = exclusive {
        if (_state.value != UpdateState.Installing) refresh(downloadAutomatically)
    }

    private fun refresh(downloadAutomatically: Boolean) {
        val ready = staged()
        _state.value = UpdateState.Checking
        try {
            queryRelease(ready, downloadAutomatically)
        } catch (canceled: CancellationException) {
            _state.value = ready ?: UpdateState.Idle
            throw canceled
        } catch (error: Exception) {
            _state.value = ready?.copy(checkError = error.message ?: "Update check failed") ?: blockedPending() ?: throw error
        }
    }

    private fun queryRelease(ready: UpdateState.Ready?, downloadAutomatically: Boolean) {
        val publish = try {
            if (lookup == null) findAndroidRelease() else lookup()
        } catch (_: MissingRelease) {
            null
        }
        if (publish == null) {
            _state.value = ready ?: blockedPending() ?: UpdateState.NoRelease
            return
        }
        val metadata = publish.assets().first { it.optString("name") == "latest.json" }
        val release = https(URL(metadata.getString("browser_download_url"))) { input, _ ->
            AndroidRelease.parse(JSONObject(readBounded(input, 65_536)))
        }
        require(publish.optString("tag_name") == "android-v" + release.version) { "The release tag and metadata disagree." }
        retainedUpdate(ready, current, release.versionCode, store.getLong("blockedVersion", -1))?.let {
            _state.value = it
            return
        }
        require(release.minSdk <= Build.VERSION.SDK_INT) { "This release requires a newer Android version." }
        val asset = publish.assets().firstOrNull { it.optString("name") == release.name }
            ?: error("The Android APK is missing from the release.")
        require(asset.getLong("size") == release.size) { "The release asset size does not match." }
        val available = UpdateState.Available(release, URL(asset.getString("browser_download_url")))
        _state.value = available
        if (downloadAutomatically) fetch(available)
    }

    private fun findAndroidRelease(): JSONObject? {
        val endpoint = "https://api.github.com/repos/" + BuildConfig.DINO_UPDATE_REPOSITORY + "/releases"
        for (page in 1..8) {
            val url = URL("$endpoint?per_page=25&page=$page")
            val releases = JSONArray(https(url, metadata = true) { input, _ -> readBounded(input, 1_500_000) })
            val release = (0 until releases.length()).asSequence().mapNotNull(releases::optJSONObject)
                .filter { !it.optBoolean("draft") && !it.optBoolean("prerelease") && ANDROID_TAG.matches(it.optString("tag_name")) }
                .firstOrNull { it.assets().any { asset -> asset.optString("name") == "latest.json" } }
            if (release != null) return release
            if (releases.length() < 25) break
        }
        return null
    }

    suspend fun download() = exclusive {
        val candidate = _state.value as? UpdateState.Available ?: return@exclusive
        fetch(candidate)
    }

    suspend fun import(source: Uri) = exclusive {
        require(source.scheme == "content")
        context.contentResolver.openInputStream(source)?.use { save(it, null) } ?: error("Could not read the APK.")
    }

    private fun fetch(candidate: UpdateState.Available) {
        https(candidate.asset) { input, size ->
            require(size <= 0 || size == candidate.release.size) { "The response size does not match the release." }
            save(input, candidate.release)
        }
    }

    private fun save(input: InputStream, manifest: AndroidRelease?) {
        val temp = File(directory, "staged.tmp.apk")
        val digest = MessageDigest.getInstance("SHA-256")
        val bytes = ByteArray(64 * 1024)
        var total = 0L
        _state.value = UpdateState.Progress(0)
        try {
            temp.outputStream().use { output ->
                while (true) {
                    val read = input.read(bytes)
                    if (read < 0) break
                    total += read
                    require(total <= (manifest?.size ?: MAX_APK_BYTES)) { "The APK exceeds the expected size." }
                    digest.update(bytes, 0, read)
                    output.write(bytes, 0, read)
                    manifest?.let { _state.value = UpdateState.Progress((total * 100L / it.size).toInt().coerceIn(0, 99)) }
                }
                output.fd.sync()
            }
            val hash = digest.digest().toHex()
            if (manifest != null) require(total == manifest.size && hash == manifest.sha256) { "The APK checksum does not match." }
            val verified = validate(temp)
            if (manifest != null) require(versionCode(verified) == manifest.versionCode) { "The APK version does not match the release." }
            java.nio.file.Files.move(
                temp.toPath(),
                downloaded.toPath(),
                java.nio.file.StandardCopyOption.REPLACE_EXISTING,
                java.nio.file.StandardCopyOption.ATOMIC_MOVE
            )
            _state.value = UpdateState.Ready(verified.versionName.orEmpty(), versionCode(verified))
        } finally {
            temp.delete()
        }
    }

    internal fun validate(file: File): PackageInfo {
        val archive = context.packageManager.getPackageArchiveInfo(file.path, signerFlag) ?: error("This file is not a readable Android APK.")
        val existing = installed
        check(archive.packageName == existing.packageName) { "This APK is for a different Android package." }
        check(versionCode(archive) > versionCode(existing)) { "This APK is not newer than the installed version." }
        check(versionCode(archive) != store.getLong("blockedVersion", -1)) { context.getString(R.string.update_blocked) }
        val currentSigners = signatures(existing)
        check(currentSigners.isNotEmpty() && signatures(archive) == currentSigners) { "The APK signing certificate does not match Dino’s installed certificate." }
        check((archive.applicationInfo?.minSdkVersion ?: Int.MAX_VALUE) <= Build.VERSION.SDK_INT) { "This APK requires a newer Android version." }
        return archive
    }

    suspend fun install() = exclusive {
        val info = validate(downloaded)
        check(context.packageManager.canRequestPackageInstalls()) { "Allow installs from Dino in Android settings, then try again." }
        val manager = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(downloaded.length())
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
        }
        val id = manager.createSession(params)
        try {
            manager.openSession(id).use { session ->
                session.openWrite("base.apk", 0, downloaded.length()).use { out ->
                    downloaded.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                val callback = PendingIntent.getBroadcast(
                    context,
                    id,
                    Intent(context, UpdateReceiver::class.java).setAction(UPDATE_RESULT),
                    PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                )

                // KTX edit discards the commit result. Do not hand off an untracked session.
                @android.annotation.SuppressLint("UseKtx")
                val transaction = store.edit()
                transaction.putInt("session", id).putLong("requestedVersion", versionCode(info))
                kotlin.check(transaction.commit())
                _state.value = UpdateState.Installing
                session.commit(callback.intentSender)
            }
        } catch (error: Exception) {
            runCatching { manager.abandonSession(id) }
            store.edit { remove("session").remove("requestedVersion") }
            throw error
        }
    }

    fun failedInstall(message: String?) {
        _state.value = UpdateState.Failed(message ?: "Android could not install this update.")
    }

    fun installResult(result: UpdateState) {
        _state.value = result
    }

    private suspend fun exclusive(task: () -> Unit) = withContext(Dispatchers.IO) {
        if (!mutex.tryLock()) return@withContext
        try {
            task()
        } catch (canceled: CancellationException) {
            throw canceled
        } catch (error: Exception) {
            _state.value = UpdateState.Failed(error.message ?: "The update could not be completed.")
        } finally {
            mutex.unlock()
        }
    }

    private fun JSONObject.assets() = optJSONArray("assets")?.let { list ->
        (0 until list.length()).mapNotNull(list::optJSONObject)
    }.orEmpty()

    private fun readBounded(stream: InputStream, max: Int): String {
        val buffer = java.io.ByteArrayOutputStream()
        val bytes = ByteArray(8192)
        var total = 0
        while (true) {
            val n = stream.read(bytes)
            if (n < 0) break
            total += n
            require(total <= max) { "The update metadata is too large." }
            buffer.write(bytes, 0, n)
        }
        return buffer.toString(Charsets.UTF_8.name())
    }

    private fun <T> https(initial: URL, metadata: Boolean = false, read: (InputStream, Long) -> T): T {
        var url = initial
        repeat(6) {
            require(
                url.protocol == "https" &&
                    url.userInfo == null &&
                    url.port in listOf(-1, 443) &&
                    url.host in setOf("api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com")
            ) {
                "Dino only accepts Android release files from GitHub."
            }
            val connection = url.openConnection() as HttpsURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                connection.setRequestProperty("User-Agent", "Dino-Android-Updater")
                if (metadata) connection.setRequestProperty("Accept", "application/vnd.github+json")
                when (val code = connection.responseCode) {
                    in 300..399 -> url = URL(url, connection.getHeaderField("Location") ?: error("Missing release redirect."))
                    404 -> throw MissingRelease()
                    200 -> return connection.inputStream.use { read(it, connection.contentLengthLong) }
                    else -> error("GitHub returned HTTP " + code)
                }
            } finally {
                connection.disconnect()
            }
        }
        error("Too many release redirects.")
    }

    private class MissingRelease : RuntimeException("No Android release is published yet.")

    @Suppress("DEPRECATION")
    private fun signatures(info: PackageInfo): Set<String> = (if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures)
        .orEmpty().map { MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).toHex() }.toSet()

    @Suppress("DEPRECATION")
    private fun versionCode(info: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

    @Suppress("DEPRECATION")
    private val signerFlag get() = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

    private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it.toInt() and 255) }

    companion object {
        const val UPDATE_RESULT = "com.shubh26000.dinobrowser.android.UPDATE_RESULT"
        private val ANDROID_TAG = Regex("android-v[0-9]+\\.[0-9]+\\.[0-9]+")
    }
}

internal object UpdateEvents {
    val confirmation = MutableStateFlow<Intent?>(null)
}

class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != DinoUpdater.UPDATE_RESULT) return
        val prefs = context.getSharedPreferences("android-updater", Context.MODE_PRIVATE)
        val id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        if (id < 0 || id != prefs.getInt("session", -1)) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            UpdateEvents.confirmation.value = if (Build.VERSION.SDK_INT >= 33) {
                intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            } else {
                legacyIntent(intent)
            }
            return
        }
        val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
        val blocked = status == PackageInstaller.STATUS_FAILURE_BLOCKED ||
            message?.contains("INSTALL_FAILED_VERIFICATION_FAILURE") == true
        prefs.edit {
            if (blocked) putLong("blockedVersion", prefs.getLong("requestedVersion", -1))
            remove("session").remove("requestedVersion")
        }
        if (blocked) File(context.noBackupFilesDir, "android-updates/candidate.apk").delete()
        if (status != PackageInstaller.STATUS_SUCCESS) {
            val result = if (blocked) {
                UpdateState.Blocked
            } else {
                UpdateState.Failed(message ?: "Android did not install the update.")
            }
            appUpdater(context).installResult(result)
        }
    }

    @Suppress("DEPRECATION")
    private fun legacyIntent(intent: Intent): Intent? = intent.getParcelableExtra<Parcelable>(Intent.EXTRA_INTENT) as? Intent
}
