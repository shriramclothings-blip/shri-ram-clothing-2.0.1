import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final bool isOffline;
  final bool isAuthExpired;

  const ApiException(
    this.message, {
    this.statusCode,
    this.isOffline = false,
    this.isAuthExpired = false,
  });

  @override
  String toString() => message;
}

class MobileUser {
  final int id;
  final String name;
  final String email;
  final String? phone;
  final String role;
  final bool isOwner;
  final String? avatarUrl;
  final String? employeeCode;
  final Set<String> permissions;

  const MobileUser({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    required this.isOwner,
    required this.permissions,
    this.phone,
    this.avatarUrl,
    this.employeeCode,
  });

  factory MobileUser.fromJson(Map<String, dynamic> j) => MobileUser(
        id: (j['id'] as num?)?.toInt() ?? 0,
        name: (j['name'] as String?) ?? 'Staff',
        email: (j['email'] as String?) ?? '',
        phone: j['phone'] as String?,
        role: (j['role'] as String?) ?? 'staff',
        isOwner: j['isOwner'] == true,
        avatarUrl: j['avatarUrl'] as String?,
        employeeCode: (j['employee_code'] ?? j['employeeCode']) as String?,
        permissions: ((j['permissions'] as List?) ?? const [])
            .map((e) => e.toString())
            .toSet(),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'email': email,
        'phone': phone,
        'role': role,
        'isOwner': isOwner,
        'avatarUrl': avatarUrl,
        'employee_code': employeeCode,
        'permissions': permissions.toList(),
      };

  bool hasAny(List<String> required) {
    if (isOwner) return true;
    return required.any(permissions.contains);
  }
}

class ApiClient {
  static const String defaultServerUrl = 'https://shri-ram-clothing-2-0-1.onrender.com';
  static const FlutterSecureStorage storage = FlutterSecureStorage();
  static const Duration jsonTimeout = Duration(seconds: 15);
  static const Duration uploadTimeout = Duration(seconds: 45);
  static const int maxUploadBytes = 10 * 1024 * 1024; // 10 MB

  static String serverUrl = defaultServerUrl;
  static String accessToken = '';
  static String refreshToken = '';
  static MobileUser? currentUser;

  static final ValueNotifier<int> sessionTick = ValueNotifier<int>(0);
  static final ValueNotifier<int> refreshTick = ValueNotifier<int>(0);
  static final ValueNotifier<bool> isOffline = ValueNotifier<bool>(false);
  static Future<bool>? _refreshInFlight;

  static bool get isAuthenticated => accessToken.isNotEmpty && currentUser != null;

  /// Normalizes base server URL, stripping trailing slashes and `/api/mobile`.
  static String normalizeBaseUrl(String raw) {
    var clean = raw.trim();
    while (clean.endsWith('/')) {
      clean = clean.substring(0, clean.length - 1);
    }
    if (clean.endsWith('/api/mobile')) {
      clean = clean.substring(0, clean.length - '/api/mobile'.length);
    } else if (clean.endsWith('/api')) {
      clean = clean.substring(0, clean.length - '/api'.length);
    }
    return clean;
  }

  static Uri buildUri(String routePath) {
    final normalizedPath = routePath.startsWith('/') ? routePath : '/$routePath';
    return Uri.parse('$serverUrl/api/mobile$normalizedPath');
  }

  static Uri buildPortalUri(String fullApiPath) {
    final clean = fullApiPath.startsWith('/') ? fullApiPath : '/$fullApiPath';
    final pathWithApi = clean.startsWith('/api/') ? clean : '/api$clean';
    return Uri.parse('$serverUrl$pathWithApi');
  }

  static Future<void> restoreSession() async {
    final savedUrl = await storage.read(key: 'server_url');
    if (savedUrl != null && savedUrl.trim().isNotEmpty) {
      serverUrl = normalizeBaseUrl(savedUrl);
    }
    accessToken = await storage.read(key: 'access_token') ?? '';
    refreshToken = await storage.read(key: 'refresh_token') ?? '';
    final userRaw = await storage.read(key: 'user_json');
    if (userRaw != null && userRaw.isNotEmpty) {
      try {
        currentUser = MobileUser.fromJson(jsonDecode(userRaw) as Map<String, dynamic>);
      } catch (_) {
        currentUser = null;
      }
    }
    sessionTick.value++;
  }

  static Future<void> saveServerUrl(String url) async {
    final norm = normalizeBaseUrl(url);
    if (!norm.startsWith('https://')) {
      throw const ApiException('Only HTTPS server addresses are allowed in production.');
    }
    serverUrl = norm;
    await storage.write(key: 'server_url', value: norm);
  }

  static Future<void> login({
    required String server,
    required String email,
    required String password,
    String? deviceId,
  }) async {
    await saveServerUrl(server);
    final identifier = email.trim();
    if (!identifier.contains('@')) {
      // Employee ID login (e.g. SRCL-00101)
      final res = await _rawJsonUri(
        'POST',
        buildPortalUri('/api/staff-calls/employee-login'),
        body: {
          'identifier': identifier,
          'password': password,
        },
        useAuth: false,
        allowRefresh: false,
      );
      final map = Map<String, dynamic>.from(res as Map);
      await _persistAuthEnvelope({
        'accessToken': (map['token'] ?? map['accessToken'] ?? '').toString(),
        'refreshToken': (map['refreshToken'] ?? '').toString(),
        'user': map['user'],
      });
      return;
    }
    final res = await _rawJsonRequest(
      'POST',
      '/auth/login',
      body: {
        'email': identifier,
        'password': password,
        if (deviceId != null) 'deviceId': deviceId,
      },
      useAuth: false,
      allowRefresh: false,
    );
    await _persistAuthEnvelope(res as Map<String, dynamic>);
  }

  static Future<void> _persistAuthEnvelope(Map<String, dynamic> data) async {
    accessToken = (data['accessToken'] as String?) ?? '';
    refreshToken = (data['refreshToken'] as String?) ?? '';
    if (data['user'] is Map<String, dynamic>) {
      currentUser = MobileUser.fromJson(data['user'] as Map<String, dynamic>);
      await storage.write(key: 'user_json', value: jsonEncode(currentUser!.toJson()));
    }
    await storage.write(key: 'access_token', value: accessToken);
    await storage.write(key: 'refresh_token', value: refreshToken);
    isOffline.value = false;
    sessionTick.value++;
    refreshTick.value++;
  }

  static Future<void> logout({String? fcmToken}) async {
    if (accessToken.isNotEmpty) {
      try {
        await _rawJsonRequest(
          'POST',
          '/auth/logout',
          body: {
            if (refreshToken.isNotEmpty) 'refreshToken': refreshToken,
            if (fcmToken != null && fcmToken.isNotEmpty) 'fcmToken': fcmToken,
          },
          allowRefresh: false,
        );
      } catch (_) {}
    }
    await clearLocalSession();
  }

  static Future<void> clearLocalSession() async {
    accessToken = '';
    refreshToken = '';
    currentUser = null;
    await storage.delete(key: 'access_token');
    await storage.delete(key: 'refresh_token');
    await storage.delete(key: 'user_json');
    await storage.delete(key: 'last_event_id');
    await storage.delete(key: 'events_initialized');
    sessionTick.value++;
  }

  static Future<bool> _tryRefresh() async {
    if (refreshToken.isEmpty) return false;
    if (_refreshInFlight != null) return _refreshInFlight!;
    final completer = Completer<bool>();
    _refreshInFlight = completer.future;
    try {
      final res = await _rawJsonRequest(
        'POST',
        '/auth/refresh',
        body: {'refreshToken': refreshToken},
        useAuth: false,
        allowRefresh: false,
      );
      await _persistAuthEnvelope(res as Map<String, dynamic>);
      completer.complete(true);
      return true;
    } catch (_) {
      await clearLocalSession();
      completer.complete(false);
      return false;
    } finally {
      _refreshInFlight = null;
    }
  }

  static String _extractError(http.Response res) {
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map && decoded['message'] != null) {
        return decoded['message'].toString();
      }
    } catch (_) {}
    return 'Request failed (HTTP ${res.statusCode})';
  }

  static Future<dynamic> get(String path) => _rawJsonRequest('GET', path);
  static Future<dynamic> post(String path, Map<String, dynamic> body) =>
      _rawJsonRequest('POST', path, body: body);
  static Future<dynamic> put(String path, Map<String, dynamic> body) =>
      _rawJsonRequest('PUT', path, body: body);
  static Future<dynamic> patch(String path, Map<String, dynamic> body) =>
      _rawJsonRequest('PATCH', path, body: body);
  static Future<dynamic> delete(String path) => _rawJsonRequest('DELETE', path);

  static Future<dynamic> portalGet(String fullApiPath) =>
      _rawJsonUri('GET', buildPortalUri(fullApiPath));
  static Future<dynamic> portalPost(String fullApiPath, Map<String, dynamic> body) =>
      _rawJsonUri('POST', buildPortalUri(fullApiPath), body: body);
  static Future<dynamic> portalPut(String fullApiPath, Map<String, dynamic> body) =>
      _rawJsonUri('PUT', buildPortalUri(fullApiPath), body: body);
  static Future<dynamic> portalPatch(String fullApiPath, Map<String, dynamic> body) =>
      _rawJsonUri('PATCH', buildPortalUri(fullApiPath), body: body);
  static Future<dynamic> portalDelete(String fullApiPath) =>
      _rawJsonUri('DELETE', buildPortalUri(fullApiPath));

  static Future<dynamic> _rawJsonRequest(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool useAuth = true,
    bool allowRefresh = true,
  }) =>
      _rawJsonUri(
        method,
        buildUri(path),
        body: body,
        useAuth: useAuth,
        allowRefresh: allowRefresh,
      );

  static Future<dynamic> _rawJsonUri(
    String method,
    Uri uri, {
    Map<String, dynamic>? body,
    bool useAuth = true,
    bool allowRefresh = true,
  }) async {
    try {
      final req = http.Request(method, uri)
        ..headers['Accept'] = 'application/json'
        ..headers['Content-Type'] = 'application/json';
      if (useAuth && accessToken.isNotEmpty) {
        req.headers['Authorization'] = 'Bearer $accessToken';
      }
      if (body != null) {
        req.body = jsonEncode(body);
      }

      final streamed = await req.send().timeout(jsonTimeout);
      final res = await http.Response.fromStream(streamed).timeout(jsonTimeout);
      isOffline.value = false;

      if (res.statusCode == 401 && allowRefresh && useAuth) {
        final refreshed = await _tryRefresh();
        if (refreshed) {
          return _rawJsonUri(method, uri, body: body, useAuth: true, allowRefresh: false);
        }
        throw const ApiException('Session expired. Please sign in again.', statusCode: 401, isAuthExpired: true);
      }

      if (res.statusCode >= 300) {
        throw ApiException(_extractError(res), statusCode: res.statusCode);
      }
      if (res.body.isEmpty) return null;
      return jsonDecode(res.body);
    } on ApiException {
      rethrow;
    } on SocketException {
      isOffline.value = true;
      throw const ApiException('No internet connection. Check your network and pull down to retry.', isOffline: true);
    } on TimeoutException {
      throw const ApiException('Request timed out. Server is taking too long to respond.');
    } catch (e) {
      throw ApiException('Network error: $e');
    }
  }

  static Future<Uint8List> downloadPortalPdfBytes(String fullApiPath) =>
      _downloadPdfUri(buildPortalUri(fullApiPath));

  static Future<Uint8List> downloadPdfBytes(String path) =>
      _downloadPdfUri(buildUri(path));

  static Future<Uint8List> _downloadPdfUri(Uri uri) async {
    try {
      final res = await http.get(
        uri,
        headers: {
          'Authorization': 'Bearer $accessToken',
          'Accept': 'application/pdf',
        },
      ).timeout(uploadTimeout);

      isOffline.value = false;
      if (res.statusCode == 401) {
        final refreshed = await _tryRefresh();
        if (refreshed) return _downloadPdfUri(uri);
        throw const ApiException('Session expired. Please sign in again.', statusCode: 401, isAuthExpired: true);
      }
      if (res.statusCode >= 300) {
        throw ApiException(_extractError(res), statusCode: res.statusCode);
      }
      return res.bodyBytes;
    } on ApiException {
      rethrow;
    } on SocketException {
      isOffline.value = true;
      throw const ApiException('No internet connection while downloading PDF.', isOffline: true);
    } on TimeoutException {
      throw const ApiException('PDF download timed out. Please try again.');
    }
  }

  static Future<void> downloadToFile(
    String url,
    String savePath, {
    void Function(int received, int? total)? onProgress,
  }) async {
    final uri = Uri.parse(url);
    if (uri.scheme != 'https') {
      throw const ApiException('Refusing non-HTTPS binary download.');
    }
    final client = http.Client();
    IOSink? sink;
    try {
      final req = http.Request('GET', uri);
      final streamed = await client.send(req).timeout(const Duration(seconds: 60));
      if (streamed.statusCode >= 300) {
        throw ApiException('Download failed (HTTP ${streamed.statusCode})', statusCode: streamed.statusCode);
      }
      final total = streamed.contentLength;
      final outFile = File(savePath);
      await outFile.parent.create(recursive: true);
      sink = outFile.openWrite();
      var received = 0;
      await for (final chunk in streamed.stream.timeout(const Duration(seconds: 60))) {
        sink.add(chunk);
        received += chunk.length;
        onProgress?.call(received, total);
      }
      await sink.flush();
      await sink.close();
      sink = null;
    } on ApiException {
      rethrow;
    } on SocketException {
      isOffline.value = true;
      throw const ApiException('No internet connection during download.', isOffline: true);
    } on TimeoutException {
      throw const ApiException('Download timed out. Please check your connection and retry.');
    } finally {
      await sink?.close();
      client.close();
    }
  }

  static Future<Map<String, dynamic>> uploadProductImage(int productId, String filePath) async {
    final file = File(filePath);
    if (!await file.exists()) {
      throw const ApiException('Selected image file no longer exists.');
    }
    final size = await file.length();
    if (size <= 0 || size > maxUploadBytes) {
      throw const ApiException('Image size must be between 1 KB and 10 MB.');
    }
    final lower = filePath.toLowerCase();
    if (!lower.endsWith('.jpg') &&
        !lower.endsWith('.jpeg') &&
        !lower.endsWith('.png') &&
        !lower.endsWith('.webp')) {
      throw const ApiException('Only JPG, PNG, or WEBP photos are supported.');
    }

    try {
      final req = http.MultipartRequest('POST', buildUri('/products/$productId/image'))
        ..headers['Authorization'] = 'Bearer $accessToken'
        ..files.add(await http.MultipartFile.fromPath('image', filePath));

      final streamed = await req.send().timeout(uploadTimeout);
      final res = await http.Response.fromStream(streamed).timeout(uploadTimeout);
      isOffline.value = false;

      if (res.statusCode == 401) {
        final refreshed = await _tryRefresh();
        if (refreshed) return uploadProductImage(productId, filePath);
        throw const ApiException('Session expired. Please sign in again.', statusCode: 401, isAuthExpired: true);
      }
      if (res.statusCode >= 300) {
        throw ApiException(_extractError(res), statusCode: res.statusCode);
      }
      return jsonDecode(res.body) as Map<String, dynamic>;
    } on ApiException {
      rethrow;
    } on SocketException {
      isOffline.value = true;
      throw const ApiException('Upload failed: No internet connection.', isOffline: true);
    } on TimeoutException {
      throw const ApiException('Photo upload timed out. Try a smaller photo or better connection.');
    }
  }
}
