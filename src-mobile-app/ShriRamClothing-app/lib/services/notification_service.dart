import 'dart:async';
import 'dart:convert';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'api_client.dart';

/// Top-level background handler required by Firebase Messaging when app is in background or closed.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
    // OS automatically displays notification payload via channel "srk_alerts" + sound "chime".
    // Track delivered eventId so polling never duplicates it upon resume.
    final eventId = int.tryParse('${message.data['eventId'] ?? ''}');
    if (eventId != null && eventId > 0) {
      await NotificationService.recordSeenEventId(eventId);
    }
  } catch (_) {}
}

class NotificationService {
  static const String channelId = 'srk_alerts';
  static const String channelName = 'Shop Alerts';
  static const String channelDescription =
      "Real-time orders, POS bills, invoices, low-stock and payment alerts for Shri Ram Clothing's";

  static final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();

  static const AndroidNotificationDetails _androidDetails = AndroidNotificationDetails(
    channelId,
    channelName,
    channelDescription: channelDescription,
    importance: Importance.max,
    priority: Priority.high,
    sound: RawResourceAndroidNotificationSound('chime'),
    playSound: true,
    enableVibration: true,
  );

  static bool _channelCreated = false;
  static bool _firebaseListenersRegistered = false;
  static bool _polling = false;
  static Timer? _pollTimer;
  static int lastEventId = 0;
  static bool _watermarkReady = false;
  static String? currentFcmToken;
  static bool firebaseInitialized = false;
  static String? firebaseInitError;
  static final Set<int> _seenEventIds = <int>{};
  static final ValueNotifier<int> unreadCount = ValueNotifier<int>(0);
  static final ValueNotifier<List<Map<String, dynamic>>> recentEvents =
      ValueNotifier<List<Map<String, dynamic>>>(<Map<String, dynamic>>[]);

  /// Creates the "srk_alerts" notification channel with chime.wav immediately at startup.
  static Future<void> initStartup() async {
    if (_channelCreated) return;
    _channelCreated = true;

    await _plugin.initialize(
      const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      ),
    );

    final androidPlugin = _plugin.resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin>();
    if (androidPlugin != null) {
      await androidPlugin.createNotificationChannel(
        const AndroidNotificationChannel(
          channelId,
          channelName,
          description: channelDescription,
          importance: Importance.max,
          playSound: true,
          sound: RawResourceAndroidNotificationSound('chime'),
          enableVibration: true,
        ),
      );
      await androidPlugin.requestNotificationsPermission();
    }

    lastEventId = int.tryParse(await ApiClient.storage.read(key: 'last_event_id') ?? '') ?? 0;
    _watermarkReady = (await ApiClient.storage.read(key: 'events_initialized')) == 'true';
    final seenRaw = await ApiClient.storage.read(key: 'seen_event_ids');
    if (seenRaw != null && seenRaw.isNotEmpty) {
      try {
        final decoded = jsonDecode(seenRaw) as List;
        for (final id in decoded) {
          final parsed = int.tryParse('$id');
          if (parsed != null) _seenEventIds.add(parsed);
        }
      } catch (_) {}
    }

    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
  }

  static Future<void> recordSeenEventId(int eventId) async {
    _seenEventIds.add(eventId);
    if (_seenEventIds.length > 200) {
      final sorted = _seenEventIds.toList()..sort();
      _seenEventIds
        ..clear()
        ..addAll(sorted.skip(sorted.length - 120));
    }
    if (eventId > lastEventId) {
      lastEventId = eventId;
      await ApiClient.storage.write(key: 'last_event_id', value: '$lastEventId');
    }
    await ApiClient.storage.write(key: 'seen_event_ids', value: jsonEncode(_seenEventIds.toList()));
  }

  static Future<void> showAlert(int id, String title, String body) async {
    await _plugin.show(
      id % 100000,
      title,
      body,
      const NotificationDetails(android: _androidDetails),
    );
  }

  static Future<void> showTestAlert() => showAlert(
        99999,
        "Shri Ram Clothing's Alert Test",
        'Your custom shop chime and notifications are active.',
      );

  /// Initializes Firebase push listeners ONCE for the lifetime of the app process.
  static Future<void> ensureFirebaseRegistered() async {
    try {
      await Firebase.initializeApp();
      firebaseInitialized = true;
      firebaseInitError = null;
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission(alert: true, badge: true, sound: true);
      await fm.setForegroundNotificationPresentationOptions(
        alert: false,
        badge: true,
        sound: false,
      );

      final tok = await fm.getToken();
      await _registerTokenOnServer(tok);

      final initialMsg = await fm.getInitialMessage();
      if (initialMsg != null) {
        final eid = int.tryParse('${initialMsg.data['eventId'] ?? ''}');
        if (eid != null && eid > 0) await recordSeenEventId(eid);
        ApiClient.refreshTick.value++;
      }

      if (!_firebaseListenersRegistered) {
        _firebaseListenersRegistered = true;

        fm.onTokenRefresh.listen((newToken) {
          _registerTokenOnServer(newToken);
        });

        FirebaseMessaging.onMessage.listen((RemoteMessage msg) async {
          final eventId = int.tryParse('${msg.data['eventId'] ?? ''}');
          final title = msg.notification?.title ?? '${msg.data['title'] ?? "Shri Ram Clothing's"}';
          final body = msg.notification?.body ?? '${msg.data['message'] ?? ''}';

          if (eventId != null && eventId > 0) {
            if (_seenEventIds.contains(eventId)) return;
            await recordSeenEventId(eventId);
            await showAlert(eventId, title, body);
          } else {
            await showAlert(DateTime.now().millisecondsSinceEpoch, title, body);
          }
          unreadCount.value++;
          ApiClient.refreshTick.value++;
          await pollEvents(suppressAlertsForCurrentTick: true);
        });

        FirebaseMessaging.onMessageOpenedApp.listen((_) {
          ApiClient.refreshTick.value++;
          pollEvents(suppressAlertsForCurrentTick: true);
        });
      }
    } catch (e) {
      firebaseInitialized = false;
      firebaseInitError = e.toString();
    }
  }

  static Future<void> _registerTokenOnServer(String? token) async {
    if (token == null || token.isEmpty) return;
    currentFcmToken = token;
    if (!ApiClient.isAuthenticated) return;
    var verStr = '1.0.0';
    try {
      final info = await PackageInfo.fromPlatform();
      verStr = '${info.version}+${info.buildNumber}';
    } catch (_) {}
    try {
      await ApiClient.post('/devices', {
        'token': token,
        'appVersion': verStr,
      });
    } catch (_) {}
  }

  static void startPollingLoop() {
    _pollTimer?.cancel();
    pollEvents();
    _pollTimer = Timer.periodic(const Duration(seconds: 12), (_) => pollEvents());
  }

  static void stopPollingLoop() {
    _pollTimer?.cancel();
    _pollTimer = null;
  }

  static void clearUnread() {
    unreadCount.value = 0;
  }

  /// Syncs events safely:
  /// - Seeds baseline watermark ONLY once on initial bootstrap without ignoring subsequent first events.
  /// - Prevents duplicate alerts for events already received via FCM.
  /// - Summarizes offline backlog (>3 queued events) into ONE notification instead of flooding.
  static Future<void> pollEvents({bool suppressAlertsForCurrentTick = false}) async {
    if (!ApiClient.isAuthenticated || _polling) return;
    _polling = true;
    try {
      // Step 1: On a fresh install/login, record existing server watermark cleanly ONCE
      // so the very first NEW event after login WILL alert!
      if (!_watermarkReady) {
        final bootstrap = await ApiClient.get('/events?after=0&limit=30') as Map<String, dynamic>;
        final list = ((bootstrap['events'] as List?) ?? const []).cast<Map<String, dynamic>>();
        recentEvents.value = list.reversed.toList();
        final latest = (bootstrap['latestId'] as num?)?.toInt() ??
            (list.isNotEmpty ? (list.last['id'] as num?)?.toInt() ?? 0 : 0);
        if (latest > lastEventId) {
          lastEventId = latest;
          await ApiClient.storage.write(key: 'last_event_id', value: '$lastEventId');
        }
        for (final e in list) {
          final eid = (e['id'] as num?)?.toInt();
          if (eid != null) _seenEventIds.add(eid);
        }
        _watermarkReady = true;
        await ApiClient.storage.write(key: 'events_initialized', value: 'true');
        await ApiClient.storage.write(key: 'seen_event_ids', value: jsonEncode(_seenEventIds.toList()));
        return;
      }

      // Step 2: Fetch strictly unseen incremental events after lastEventId
      final res = await ApiClient.get('/events?after=$lastEventId&limit=50') as Map<String, dynamic>;
      final newList = ((res['events'] as List?) ?? const []).cast<Map<String, dynamic>>();
      if (newList.isEmpty) return;

      final unseen = <Map<String, dynamic>>[];
      for (final e in newList) {
        final eid = (e['id'] as num?)?.toInt() ?? 0;
        if (eid > 0 && !_seenEventIds.contains(eid)) {
          unseen.add(e);
        }
        if (eid > 0) await recordSeenEventId(eid);
      }

      if (unseen.isNotEmpty) {
        // Prepend newest events to live feed cache
        final merged = <Map<String, dynamic>>[
          ...unseen.reversed,
          ...recentEvents.value,
        ];
        recentEvents.value = merged.take(60).toList();
        unreadCount.value += unseen.length;
        ApiClient.refreshTick.value++;

        if (!suppressAlertsForCurrentTick) {
          if (unseen.length > 3) {
            final latest = unseen.last;
            await showAlert(
              (latest['id'] as num?)?.toInt() ?? 1,
              '${unseen.length} New Shop Alerts',
              'Latest: ${latest['title']} — ${latest['message']}',
            );
          } else {
            for (final e in unseen) {
              await showAlert(
                (e['id'] as num?)?.toInt() ?? 0,
                '${e['title'] ?? "Shri Ram Clothing's"}',
                '${e['message'] ?? ''}',
              );
            }
          }
        }
      }
    } catch (_) {
      // Offline/retry handled smoothly by ApiClient.isOffline and next tick.
    } finally {
      _polling = false;
    }
  }
}
