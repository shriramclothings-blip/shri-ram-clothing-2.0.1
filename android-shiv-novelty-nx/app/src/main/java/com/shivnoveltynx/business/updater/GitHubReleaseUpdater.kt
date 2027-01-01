package com.shivnoveltynx.business.updater

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.net.Uri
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

/**
 * Verified GitHub Releases APK updater.
 * - Compares remote semantic version against BuildConfig.VERSION_NAME
 * - Downloads APK into private app storage
 * - Verifies SHA-256 digest (when published)
 * - Verifies APK signing certificate matches currently installed app (prevents tampered APKs!)
 * - Launches official Android installer (requires user confirmation, never silent install)
 */
object GitHubReleaseUpdater {
    fun isNewerVersion(remote: String?, current: String = BuildConfig.VERSION_NAME): Boolean {
        if (remote.isNullOrBlank()) return false
        val rParts = remote.trim().removePrefix("v").removePrefix("snnx-v").split(".").map { it.toIntOrNull() ?: 0 }
        val cParts = current.trim().removePrefix("v").split(".").map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(rParts.size, cParts.size)
        for (i in 0 until maxLen) {
            val rv = rParts.getOrElse(i) { 0 }
            val cv = cParts.getOrElse(i) { 0 }
            if (rv != cv) return rv > cv
        }
        return false
    }

    suspend fun downloadAndVerifyApk(context: Context, release: ReleaseInfo): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val url = release.apkUrl ?: error("No APK download URL in release")
            val dir = File(context.filesDir, "updates").apply { mkdirs() }
            val apkFile = File(dir, "shiv-novelty-nx-${release.version ?: "latest"}.apk")

            val req = Request.Builder().url(url).build()
            OkHttpClient().newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Download failed (HTTP ${resp.code})")
                resp.body?.byteStream()?.use { input ->
                    apkFile.outputStream().use { output -> input.copyTo(output) }
                } ?: error("Empty APK response")
            }

            // 1. Verify SHA-256 integrity
            if (!release.sha256.isNullOrBlank()) {
                val actual = sha256Of(apkFile)
                if (!actual.equals(release.sha256.trim(), ignoreCase = true)) {
                    apkFile.delete()
                    error("APK integrity check failed (SHA-256 mismatch). Update aborted.")
                }
            }

            // 2. Verify signing identity matches installed app (skip only on debug builds)
            if (!BuildConfig.DEBUG && !signaturesMatch(context, apkFile)) {
                apkFile.delete()
                error("Signing key mismatch: this device has an older build signed with a different key. Uninstall it once, then install the latest signed release from GitHub — all future updates will install automatically.")
            }

            apkFile
        }
    }

    /**
     * Direct GitHub Releases fallback so live updates still work even if Render hits GitHub rate limits.
     */
    suspend fun fetchLatestDirectlyFromGitHub(): ReleaseInfo? = withContext(Dispatchers.IO) {
        runCatching {
            val client = OkHttpClient()
            val req = Request.Builder()
                .url("https://api.github.com/repos/${BuildConfig.GITHUB_REPO}/releases")
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "ShivNoveltyNX-Android/${BuildConfig.VERSION_NAME}")
                .build()
            client.newCall(req).execute().use { resp ->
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
                            client.newCall(Request.Builder().url(sUrl).build()).execute().use { sr ->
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

    fun launchInstaller(context: Context, apkFile: File): Result<Unit> = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            val permIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(permIntent)
            error("Enable 'Allow from this source' in Settings, then tap Install Update again.")
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apkFile)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    private fun sha256Of(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(8192)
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
        val installedSigs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
                .signingInfo?.apkContentsSigners?.map { it.toByteArray() }
        } else {
            pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
                .signatures?.map { it.toByteArray() }
        } ?: return false

        val archiveSigs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES)
                ?.signingInfo?.apkContentsSigners?.map { it.toByteArray() }
        } else {
            pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.GET_SIGNATURES)
                ?.signatures?.map { it.toByteArray() }
        } ?: return false

        return archiveSigs.any { a -> installedSigs.any { i -> a.contentEquals(i) } }
    }
}
