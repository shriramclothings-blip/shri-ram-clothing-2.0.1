import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';
import 'api_client.dart';

class AppReleaseInfo {
  final String versionName;
  final int versionCode;
  final String releaseNumber;
  final String tag;
  final String apkUrl;
  final String sha256;
  final int fileSizeBytes;
  final String releaseNotes;
  final bool isMandatory;
  final String? publishedAt;

  const AppReleaseInfo({
    required this.versionName,
    required this.versionCode,
    required this.releaseNumber,
    required this.tag,
    required this.apkUrl,
    required this.sha256,
    required this.fileSizeBytes,
    required this.releaseNotes,
    required this.isMandatory,
    this.publishedAt,
  });

  factory AppReleaseInfo.fromJson(Map<String, dynamic> j) => AppReleaseInfo(
        versionName: (j['versionName'] ?? j['version_name'] ?? '1.0.0').toString(),
        versionCode: int.tryParse('${j['versionCode'] ?? j['version_code'] ?? 1}') ?? 1,
        releaseNumber: (j['releaseNumber'] ?? j['release_number'] ?? 'SRC-MOB-0001').toString(),
        tag: (j['tag'] ?? '').toString(),
        apkUrl: (j['apkUrl'] ?? j['apk_url'] ?? '').toString(),
        sha256: (j['sha256'] ?? '').toString(),
        fileSizeBytes: ((j['fileSizeBytes'] ?? j['file_size_bytes'] ?? 0) as num).toInt(),
        releaseNotes: (j['releaseNotes'] ?? j['release_notes'] ?? '').toString(),
        isMandatory: j['isMandatory'] == true || j['is_mandatory'] == true,
        publishedAt: (j['publishedAt'] ?? j['published_at'])?.toString(),
      );
}

class UpdateCheckResult {
  final String currentVersionName;
  final int currentVersionCode;
  final bool updateAvailable;
  final AppReleaseInfo? latest;

  const UpdateCheckResult({
    required this.currentVersionName,
    required this.currentVersionCode,
    required this.updateAvailable,
    this.latest,
  });
}

class UpdateService {
  static const MethodChannel _channel = MethodChannel('com.shriramclothing/updater');
  static final ValueNotifier<UpdateCheckResult?> latestCheck = ValueNotifier<UpdateCheckResult?>(null);

  static Future<(String versionName, int versionCode)> currentAppVersion() async {
    try {
      final info = await PackageInfo.fromPlatform();
      final code = int.tryParse(info.buildNumber) ?? 1;
      return (info.version, code);
    } catch (_) {
      return ('1.0.0', 2);
    }
  }

  static Future<UpdateCheckResult> checkForUpdates({bool silent = false}) async {
    final (vName, vCode) = await currentAppVersion();
    try {
      final raw = await ApiClient.get('/releases/latest?currentCode=$vCode');
      final map = Map<String, dynamic>.from(raw as Map);
      final latestMap = map['latest'];
      final latest = latestMap is Map
          ? AppReleaseInfo.fromJson(Map<String, dynamic>.from(latestMap))
          : null;
      final available = map['updateAvailable'] == true ||
          (latest != null && latest.versionCode > vCode);
      final result = UpdateCheckResult(
        currentVersionName: vName,
        currentVersionCode: vCode,
        updateAvailable: available,
        latest: latest,
      );
      latestCheck.value = result;
      return result;
    } catch (e) {
      if (silent) {
        return UpdateCheckResult(
          currentVersionName: vName,
          currentVersionCode: vCode,
          updateAvailable: false,
        );
      }
      rethrow;
    }
  }

  /// Downloads the APK to temporary cache, verifies optional SHA-256 checksum,
  /// and triggers the Android PackageInstaller Intent.
  static Future<Map<String, dynamic>> downloadAndInstall(
    AppReleaseInfo release, {
    void Function(int received, int? total)? onProgress,
  }) async {
    if (release.apkUrl.isEmpty) {
      throw const ApiException('No APK download URL found for this release.');
    }
    final tmpDir = await getTemporaryDirectory();
    final safeTag = release.versionName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final filePath = '${tmpDir.path}/ShriRamClothings-v$safeTag-${release.versionCode}.apk';

    await ApiClient.downloadToFile(release.apkUrl, filePath, onProgress: onProgress);

    final apkFile = File(filePath);
    if (!await apkFile.exists() || await apkFile.length() < 1024 * 100) {
      throw const ApiException('Downloaded APK file appears incomplete or corrupted.');
    }

    if (release.sha256.trim().isNotEmpty) {
      final bytes = await apkFile.readAsBytes();
      final actualDigest = sha256.convert(bytes).toString().toLowerCase();
      final expected = release.sha256.trim().toLowerCase();
      if (actualDigest != expected) {
        await apkFile.delete();
        throw const ApiException('Security checksum verification failed. Update aborted.');
      }
    }

    final installResult = await _channel.invokeMapMethod<String, dynamic>(
      'installApk',
      {'path': filePath},
    );
    return Map<String, dynamic>.from(installResult ?? const {'launched': true});
  }

  static Future<bool> isIgnoringBatteryOptimizations() async {
    try {
      final res = await _channel.invokeMethod<bool>('isIgnoringBatteryOptimizations');
      return res ?? true;
    } catch (_) {
      return true;
    }
  }

  static Future<void> openBatterySettings() async {
    try {
      await _channel.invokeMethod('openBatterySettings');
    } catch (_) {}
  }

  static Future<void> openNotificationSettings() async {
    try {
      await _channel.invokeMethod('openNotificationSettings');
    } catch (_) {}
  }
}
