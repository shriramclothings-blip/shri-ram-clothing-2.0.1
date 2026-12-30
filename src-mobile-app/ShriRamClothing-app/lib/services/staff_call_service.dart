import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:http/http.dart' as http;
import 'package:socket_io_client/socket_io_client.dart' as IO;
import 'api_client.dart';
import 'notification_service.dart';

/// Real-time Counter Staff Call & WebRTC Voice Service for Shri Ram Clothing's Android App.
/// Connects over Socket.IO `/staff-calls` using open-source Google/Cloudflare STUN servers.
class StaffCallService {
  static IO.Socket? _socket;
  static RTCPeerConnection? _pc;
  static MediaStream? _localStream;
  static final List<RTCIceCandidate> _pendingIce = <RTCIceCandidate>[];

  static final ValueNotifier<Map<String, dynamic>?> incomingCall = ValueNotifier(null);
  static final ValueNotifier<Map<String, dynamic>?> activeCall = ValueNotifier(null);
  static final ValueNotifier<String> status = ValueNotifier('idle'); // idle|ringing|connecting|connected|ended
  static final ValueNotifier<bool> muted = ValueNotifier(false);
  static final ValueNotifier<bool> speakerOn = ValueNotifier(true);
  static final ValueNotifier<bool> connectedToServer = ValueNotifier(false);
  static final ValueNotifier<bool> hasRemoteVideo = ValueNotifier(false);
  static RTCVideoRenderer? remoteVideoRenderer;
  static bool _rendererReady = false;

  static Future<void> _ensureRenderer() async {
    if (_rendererReady && remoteVideoRenderer != null) return;
    final r = RTCVideoRenderer();
    await r.initialize();
    remoteVideoRenderer = r;
    _rendererReady = true;
  }

  static VoidCallback? onOpenIncomingScreen;

  static const List<Map<String, dynamic>> _iceServers = [
    {'urls': 'stun:stun.l.google.com:19302'},
    {'urls': 'stun:stun1.l.google.com:19302'},
    {'urls': 'stun:stun.cloudflare.com:3478'},
  ];

  static String get _baseOrigin => ApiClient.normalizeBaseUrl(ApiClient.serverUrl);

  static void connect() {
    if (!ApiClient.isAuthenticated) return;
    if (_socket != null && _socket!.connected) return;

    try {
      _socket?.dispose();
    } catch (_) {}

    _socket = IO.io(
      '$_baseOrigin/staff-calls',
      IO.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .enableAutoConnect()
          .enableReconnection()
          .setReconnectionAttempts(999)
          .build(),
    );

    _socket!.onConnect((_) {
      connectedToServer.value = true;
      _socket!.emit('sc:join_staff', {'token': ApiClient.accessToken});
    });

    _socket!.onDisconnect((_) {
      connectedToServer.value = false;
    });

    _socket!.on('sc:call_incoming', (data) {
      if (data is Map) {
        final call = Map<String, dynamic>.from(data);
        final myId = ApiClient.currentUser?.id;
        final assigned = (call['assignedStaffIds'] as List?) ?? const [];
        // Show ring if assigned to this employee OR if no specific employee is assigned (broadcast fallback)
        if (assigned.isEmpty || (myId != null && assigned.any((e) => '$e' == '$myId'))) {
          incomingCall.value = call;
          status.value = 'ringing';
          NotificationService.showAlert(
            9001,
            '📞 Customer Call — ${call['counterLabel'] ?? 'Counter'}',
            '${call['customerName'] ?? 'Guest'} · ₹${call['cartTotal'] ?? 0} (${call['itemCount'] ?? 0} items)',
          );
          onOpenIncomingScreen?.call();
        }
      }
    });

    _socket!.on('sc:call_accepted', (data) {
      if (data is Map) {
        final call = Map<String, dynamic>.from(data);
        final pickedId = call['pickedBy'] is Map ? '${call['pickedBy']['userId']}' : '';
        if (pickedId != '${ApiClient.currentUser?.id}' && incomingCall.value?['id'] == call['id']) {
          incomingCall.value = null;
          if (activeCall.value == null) status.value = 'idle';
        }
      }
    });

    _socket!.on('sc:live_cart', (data) {
      if (data is Map) {
        final call = Map<String, dynamic>.from(data);
        if (activeCall.value?['id'] == call['id']) activeCall.value = call;
        if (incomingCall.value?['id'] == call['id']) incomingCall.value = call;
      }
    });

    _socket!.on('sc:webrtc_offer', (data) async {
      if (data is! Map) return;
      final callId = data['callId']?.toString();
      final sdp = data['sdp'];
      if (callId == null || sdp is! Map) return;
      try {
        final pc = await _ensurePeerConnection(callId);
        await pc.setRemoteDescription(
          RTCSessionDescription(sdp['sdp']?.toString(), sdp['type']?.toString()),
        );
        final answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        _socket?.emit('sc:webrtc_answer', {
          'callId': callId,
          'sdp': {'sdp': answer.sdp, 'type': answer.type},
          'from': 'staff',
        });
        for (final c in _pendingIce) {
          await pc.addCandidate(c);
        }
        _pendingIce.clear();
        status.value = 'connected';
      } catch (e) {
        debugPrint('WebRTC offer error: $e');
      }
    });

    _socket!.on('sc:webrtc_ice', (data) async {
      if (data is! Map || data['from'] == 'staff') return;
      final cand = data['candidate'];
      if (cand is! Map) return;
      final ice = RTCIceCandidate(
        cand['candidate']?.toString(),
        cand['sdpMid']?.toString(),
        (cand['sdpMLineIndex'] as num?)?.toInt(),
      );
      if (_pc == null) {
        _pendingIce.add(ice);
      } else {
        try {
          await _pc!.addCandidate(ice);
        } catch (_) {}
      }
    });

    _socket!.on('sc:call_ended', (data) {
      final id = data is Map ? data['id']?.toString() : null;
      if (id == null || incomingCall.value?['id'] == id || activeCall.value?['id'] == id) {
        _cleanupMedia();
        incomingCall.value = null;
        activeCall.value = null;
        status.value = 'ended';
      }
    });
  }

  static void disconnect() {
    _cleanupMedia();
    try {
      _socket?.disconnect();
      _socket?.dispose();
    } catch (_) {}
    _socket = null;
    incomingCall.value = null;
    activeCall.value = null;
    status.value = 'idle';
    connectedToServer.value = false;
  }

  static Future<RTCPeerConnection> _ensurePeerConnection(String callId) async {
    if (_pc != null) return _pc!;
    final pc = await createPeerConnection({'iceServers': _iceServers});
    _pc = pc;
    await _ensureRenderer();
    pc.onTrack = (RTCTrackEvent event) {
      if (event.track.kind == 'video' && event.streams.isNotEmpty) {
        remoteVideoRenderer?.srcObject = event.streams.first;
        hasRemoteVideo.value = true;
      }
    };
    try {
      // Staff side is strictly audio-only (customer never sees staff video).
      _localStream = await navigator.mediaDevices.getUserMedia({'audio': true, 'video': false});
      for (final track in _localStream!.getTracks()) {
        await pc.addTrack(track, _localStream!);
      }
      await Helper.setSpeakerphoneOn(speakerOn.value);
    } catch (e) {
      debugPrint('Audio mic error: $e');
    }
    pc.onIceCandidate = (c) {
      _socket?.emit('sc:webrtc_ice', {
        'callId': callId,
        'candidate': {'candidate': c.candidate, 'sdpMid': c.sdpMid, 'sdpMLineIndex': c.sdpMLineIndex},
        'from': 'staff',
      });
    };
    pc.onConnectionState = (st) {
      if (st == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        status.value = 'connected';
      } else if (st == RTCPeerConnectionState.RTCPeerConnectionStateFailed ||
          st == RTCPeerConnectionState.RTCPeerConnectionStateClosed) {
        status.value = 'ended';
      }
    };
    return pc;
  }

  static Future<bool> acceptIncomingCall() async {
    final call = incomingCall.value;
    if (call == null) return false;
    final callId = call['id'].toString();
    status.value = 'connecting';
    muted.value = false;

    try {
      // Join the call room BEFORE accepting via REST so we never miss the customer's WebRTC offer.
      _socket?.emit('sc:join_call', {'callId': callId});
      await _ensurePeerConnection(callId);

      final res = await http.post(
        Uri.parse('$_baseOrigin/api/staff-calls/$callId/accept'),
        headers: {
          'Authorization': 'Bearer ${ApiClient.accessToken}',
          'Content-Type': 'application/json',
        },
      );
      if (res.statusCode >= 200 && res.statusCode < 300) {
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        activeCall.value = (decoded['call'] as Map<String, dynamic>?) ?? call;
        incomingCall.value = null;
        return true;
      }
      _cleanupMedia();
    } catch (e) {
      _cleanupMedia();
      debugPrint('Accept call error: $e');
    }
    status.value = 'idle';
    return false;
  }

  static Future<void> rejectIncomingCall() async {
    final call = incomingCall.value;
    if (call == null) return;
    final callId = call['id'].toString();
    incomingCall.value = null;
    status.value = 'idle';
    _socket?.emit('sc:reject', {'callId': callId});
    try {
      await http.post(
        Uri.parse('$_baseOrigin/api/staff-calls/$callId/reject'),
        headers: {'Authorization': 'Bearer ${ApiClient.accessToken}'},
      );
    } catch (_) {}
  }

  static Future<void> endActiveCall() async {
    final call = activeCall.value ?? incomingCall.value;
    final callId = call?['id']?.toString();
    _cleanupMedia();
    activeCall.value = null;
    incomingCall.value = null;
    status.value = 'idle';
    if (callId != null) {
      _socket?.emit('sc:end', {'callId': callId, 'reason': 'staff_ended'});
      try {
        await http.post(
          Uri.parse('$_baseOrigin/api/staff-calls/$callId/end'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'reason': 'staff_ended'}),
        );
      } catch (_) {}
    }
  }

  static void toggleMute() {
    muted.value = !muted.value;
    if (_localStream != null) {
      for (final t in _localStream!.getAudioTracks()) {
        t.enabled = !muted.value;
      }
    }
  }

  static Future<void> toggleSpeaker() async {
    speakerOn.value = !speakerOn.value;
    try {
      await Helper.setSpeakerphoneOn(speakerOn.value);
    } catch (_) {}
  }

  static void _cleanupMedia() {
    try {
      _localStream?.getTracks().forEach((t) => t.stop());
      _localStream?.dispose();
    } catch (_) {}
    try {
      _pc?.close();
    } catch (_) {}
    _localStream = null;
    _pc = null;
    _pendingIce.clear();
    hasRemoteVideo.value = false;
    if (_rendererReady && remoteVideoRenderer != null) {
      try {
        remoteVideoRenderer!.srcObject = null;
      } catch (_) {}
    }
  }
}
