package com.shivnoveltynx.business.updater

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.shivnoveltynx.business.BuildConfig
import com.shivnoveltynx.business.data.model.ReleaseInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Verified GitHub Releases APK updater — compatible with Android 7.0 (API 24) through Android 15/16+ (API 35+).
 * - Dedicated OkHttp client with generous timeouts and full HTTPS redirect support (GitHub -> CDN)
 * - Streams to .part temp file with live percentage progress callback
 * - Cleans stale APKs before downloading
 * - Verifies SHA-256 digest and permanent signing certificate (including key-rotation history on API 28+)
 * - Explicitly grants FileProvider URI + ClipData permissions to package installer activities across all OEMs
 */
object GitHubReleaseUpdater {
    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .retryOnConnectionFailure(true)
            .build()
    }

    fun isNewerVersion(remote: String?, current: String = BuildConfig.VERSION_NAME): Boolean {
        if (remote.isNullOrBlank()) return false
        val rParts = remote.trim().removePrefix("snnx-v").removePrefix("SNNX-V").removePrefix("v").removePrefix("V")
            .split(".").map { it.toIntOrNull() ?: 0 }
        val cParts = current.trim().removePrefix("v").removePrefix("V")
            .split(".").map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(rParts.size, cParts.size)
        for (i in 0 until maxLen) {
            val rv = rParts.getOrElse(i) { 0 }
            val cv = cParts.getOrElse(i) { 0 }
            if (rv != cv) return rv > cv
        }
        return false
    }

    suspend fun downloadAndVerifyApk(
        context: Context,
        release: ReleaseInfo,
        onProgress: ((percent: Int, downloadedBytes: Long, totalBytes: Long) -> Unit)? = null,
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val url = release.apkUrl ?: error("No APK download URL found in release.")
            val dir = File(context.filesDir, "updates").apply { mkdirs() }

            // Clean stale previous downloads to avoid wasting storage or serving corrupt partial APKs
            dir.listFiles()?.forEach { old ->
                runCatching { if (old.isFile) old.delete() }
            }

            val safeVer = (release.version ?: "latest").replace(Regex("[^A-Za-z0-9._-]"), "_")
            val partFile = File(dir, "shiv-novelty-nx-$safeVer.apk.part")
            val finalFile = File(dir, "shiv-novelty-nx-$safeVer.apk")

            val req = Request.Builder()
                .url(url)
                .header("User-Agent", "ShivNoveltyNX-Android/${BuildConfig.VERSION_NAME}")
                .build()

            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Download failed (HTTP ${resp.code}). Please check your internet connection.")
                val body = resp.body ?: error("Empty APK response from server.")
                val totalBytes = if (body.contentLength() > 0L) body.contentLength() else release.apkSize
                var downloaded = 0L
                var lastPct = -1

                body.byteStream().use { input ->
                    partFile.outputStream().use { output ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            downloaded += read
                            if (totalBytes > 0L) {
                                val pct = ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100)
                                if (pct != lastPct) {
                                    lastPct = pct
                                    if (onProgress != null) {
                                        withContext(Dispatchers.Main) {
                                            onProgress(pct, downloaded, totalBytes)
                                        }
                                    }
                                }
                            }
                        }
                        output.flush()
                    }
                }
            }

            if (!partFile.exists() || partFile.length() < 1024L * 1024L) {
                partFile.delete()
                error("Downloaded APK looks incomplete (${partFile.length()} bytes). Please retry.")
            }

            // 1. Verify SHA-256 integrity
            if (!release.sha256.isNullOrBlank()) {
                val actual = sha256Of(partFile)
                if (!actual.equals(release.sha256.trim(), ignoreCase = true)) {
                    partFile.delete()
                    error("APK integrity check failed (SHA-256 mismatch). Update aborted for safety.")
                }
            }

            // 2. Verify signing identity matches installed app (prevents Android package conflict error!)
            if (!BuildConfig.DEBUG && !signaturesMatch(context, partFile)) {
                partFile.delete()
                error("Signing key mismatch: this phone has an older build signed with a different key. Uninstall it once and install v${release.version} from GitHub — all future updates will install automatically.")
            }

            if (finalFile.exists()) finalFile.delete()
            if (!partFile.renameTo(finalFile)) {
                partFile.copyTo(finalFile, overwrite = true)
                partFile.delete()
            }

            if (onProgress != null) {
                withContext(Dispatchers.Main) { onProgress(100, finalFile.length(), finalFile.length()) }
            }

            finalFile
        }
    }

    /**
     * Direct GitHub Releases fallback so live updates still work even if Render hits GitHub rate limits.
     */
    suspend fun fetchLatestDirectlyFromGitHub(): ReleaseInfo? = withContext(Dispatchers.IO) {
        runCatching {
            val req = Request.Builder()
                .url("https://api.github.com/repos/${BuildConfig.GITHUB_REPO}/releases")
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "ShivNoveltyNX-Android/${BuildConfig.VERSION_NAME}")
                .build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext null
                val arr = JSONArray(resp.body?.string().orEmpty())
                for (i in 0 until arr.length()) {
                    val rel = arr.getJSONObject(i)
                    val tag = rel.optString("tag_name")
                    if (!tag.lowercase().startsWith("snnx-v") || rel.optBoolean("draft", false)) continue
                    val assets = rel.optJSONArray("assets") ?: continue
                    var apkUrl: String? = null
                    var apkSize = 0L
                    var shaUrl: String? = null
                    for (j in 0 until assets.length()) {
                        val a = assets.getJSONObject(j)
                        val name = a.optString("name").lowercase()
                        if (name.endsWith(".apk")) {
                            apkUrl = a.optString("browser_download_url")
                            apkSize = a.optLong("size", 0L)
                        } else if (name.endsWith(".sha256")) {
                            shaUrl = a.optString("browser_download_url")
                        }
                    }
                    if (apkUrl.isNullOrBlank()) continue
                    val sha256 = shaUrl?.let { sUrl ->
                        runCatching {
                            httpClient.newCall(Request.Builder().url(sUrl).build()).execute().use { sr ->
                                if (sr.isSuccessful) sr.body?.string()?.trim()?.split(Regex("\\s+"))?.firstOrNull() else null
                            }
                        }.getOrNull()
                    }
                    return@withContext ReleaseInfo(
                        success = true,
                        available = true,
                        version = tag.removePrefix("snnx-v").removePrefix("SNNX-V"),
                        tag = tag,
                        releaseNotes = rel.optString("body"),
                        publishedAt = rel.optString("published_at"),
                        apkUrl = apkUrl,
                        apkSize = apkSize,
                        sha256 = sha256,
                    )
                }
                null
            }
        }.getOrNull()
    }

    /**
     * Opens the official Android package installer cleanly across Android 7.0 (API 24) through Android 15/16+ (API 35+).
     */
    fun launchInstaller(context: Context, apkFile: File): Result<Unit> = runCatching {
        if (!apkFile.exists() || apkFile.length() == 0L) {
            error("Update file missing. Tap Download & Install to retry.")
        }

        // Android 8.0+ (API 26+): check per-app "Install unknown apps" permission
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            val permIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(permIntent)
            error("Enable 'Allow from this source' in Settings, return here, and tap Install Update.")
        }

        val authority = "${context.packageName}.fileprovider"
        val uri = FileProvider.getUriForFile(context, authority, apkFile)

        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            clipData = ClipData.newRawUri("APK Update", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }

        // Explicit grant for strict OEM installers (Xiaomi/HyperOS, Vivo, Oppo, Realme, Samsung) & Android 7.0/7.1
        val matches = context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
        for (info in matches) {
            runCatching {
                context.grantUriPermission(
                    info.activityInfo.packageName,
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
        }

        if (matches.isEmpty() && intent.resolveActivity(context.packageManager) == null) {
            error("No APK installer found on this device. Open the release link in your browser to install.")
        }

        context.startActivity(intent)
    }

    private fun sha256Of(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(16 * 1024)
            while (true) {
                val read = input.read(buf)
                if (read <= 0) break
                digest.update(buf, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    @Suppress("DEPRECATION")
    private fun signaturesMatch(context: Context, apkFile: File): Boolean {
        val pm = context.packageManager
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val installedInfo = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                val installedSigs = (installedInfo.signingInfo?.apkContentsSigners?.toList().orEmpty() +
                    installedInfo.signingInfo?.signingCertificateHistory?.toList().orEmpty())
                    .map { it.toByteArray() }
                if (installedSigs.isEmpty()) return false

                val archiveInfo = pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES)
                    ?: return false
                val archiveSigs = (archiveInfo.signingInfo?.apkContentsSigners?.toList().orEmpty() +
                    archiveInfo.signingInfo?.signingCertificateHistory?.toList().orEmpty())
                    .map { it.toByteArray() }
                if (archiveSigs.isEmpty()) return false

                archiveSigs.any { a -> installedSigs.any { i -> a.contentEquals(i) } }
            } else {
                // Android 7.0 – 8.1 (API 24 – 27)
                val installedSigs = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
                    .signatures?.map { it.toByteArray() }.orEmpty()
                val archiveSigs = pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.GET_SIGNATURES)
                    ?.signatures?.map { it.toByteArray() }.orEmpty()
                if (installedSigs.isEmpty() || archiveSigs.isEmpty()) return false
                archiveSigs.any { a -> installedSigs.any { i -> a.contentEquals(i) } }
            }
        } catch (_: Exception) {
            false
        }
    }
}
