import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import '../services/staff_call_service.dart';
import '../theme/brand_theme.dart';

/// Luxury Incoming & Active Live Voice Call Screen with real-time Customer Billing Mirror
/// and live customer activity feed for Shri Ram Clothing's Staff & Admin Android App.
class StaffCallScreen extends StatefulWidget {
  const StaffCallScreen({super.key});

  @override
  State<StaffCallScreen> createState() => _StaffCallScreenState();
}

class _StaffCallScreenState extends State<StaffCallScreen> {
  Timer? _timer;
  int _elapsedSec = 0;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (StaffCallService.status.value == 'connected' && mounted) {
        setState(() => _elapsedSec++);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  String _fmtDuration(int sec) {
    final m = (sec ~/ 60).toString().padLeft(2, '0');
    final s = (sec % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF121210),
      body: SafeArea(
        child: ValueListenableBuilder<String>(
          valueListenable: StaffCallService.status,
          builder: (_, st, __) {
            final call = StaffCallService.activeCall.value ?? StaffCallService.incomingCall.value;
            if (call == null || st == 'idle' || st == 'ended') {
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (mounted && Navigator.of(context).canPop()) Navigator.of(context).pop();
              });
              return const Center(child: CircularProgressIndicator(color: BrandTheme.gold));
            }

            final isRinging = st == 'ringing' && StaffCallService.activeCall.value == null;
            final cart = (call['cartSnapshot'] as List?) ?? const [];
            final acts = (call['activities'] as List?) ?? const [];
            final total = call['cartTotal'] ?? 0;
            final counterLabel = (call['counterLabel'] ?? 'Main Billing Counter').toString();
            final customerName = (call['customerName'] ?? 'Walk-in Guest').toString();
            final payMethod = (call['paymentMethod'] ?? '').toString().toUpperCase();

            return Column(
              children: [
                // Top Brand / Call Status Header
                Container(
                  padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
                  decoration: BoxDecoration(
                    color: const Color(0xFF1D1D1A),
                    border: Border(bottom: BorderSide(color: BrandTheme.gold.withValues(alpha: 0.4))),
                  ),
                  child: Column(
                    children: [
                      Text(
                        isRinging
                            ? 'INCOMING CUSTOMER CALL'
                            : (st == 'connecting' ? 'CONNECTING VOICE...' : 'LIVE VOICE ASSIST'),
                        style: TextStyle(
                          color: isRinging ? BrandTheme.gold : Colors.greenAccent,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 2.0,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        counterLabel,
                        style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '$customerName  ·  ₹$total (${cart.length} item${cart.length == 1 ? '' : 's'})${payMethod.isNotEmpty ? '  ·  $payMethod' : ''}',
                        style: const TextStyle(color: Color(0xFFA69F92), fontSize: 13),
                      ),
                      if (st == 'connected') ...[
                        const SizedBox(height: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
                          decoration: BoxDecoration(
                            color: Colors.green.withValues(alpha: 0.2),
                            borderRadius: BorderRadius.circular(99),
                          ),
                          child: Text(
                            _fmtDuration(_elapsedSec),
                            style: const TextStyle(color: Colors.greenAccent, fontWeight: FontWeight.w800, fontSize: 15),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),

                // Live Customer Billing Mirror + Activity Feed
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      // Internal One-Way Live Customer Camera View (never sent back to customer)
                      ValueListenableBuilder<bool>(
                        valueListenable: StaffCallService.hasRemoteVideo,
                        builder: (_, hasVid, __) {
                          if (!hasVid || StaffCallService.remoteVideoRenderer == null) {
                            return const SizedBox.shrink();
                          }
                          return Container(
                            margin: const EdgeInsets.only(bottom: 14),
                            height: 220,
                            clipBehavior: Clip.antiAlias,
                            decoration: BoxDecoration(
                              color: Colors.black,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: BrandTheme.gold.withValues(alpha: 0.7), width: 1.5),
                            ),
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                RTCVideoView(
                                  StaffCallService.remoteVideoRenderer!,
                                  objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                                ),
                                Positioned(
                                  top: 10,
                                  left: 10,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: Colors.black.withValues(alpha: 0.72),
                                      borderRadius: BorderRadius.circular(99),
                                      border: Border.all(color: Colors.redAccent.withValues(alpha: 0.7)),
                                    ),
                                    child: const Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.circle, size: 8, color: Colors.redAccent),
                                        SizedBox(width: 5),
                                        Text(
                                          'LIVE COUNTER CAM',
                                          style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 0.9),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                      const Text(
                        'LIVE CUSTOMER BAG',
                        style: TextStyle(color: BrandTheme.gold, fontSize: 11.5, fontWeight: FontWeight.w800, letterSpacing: 1.5),
                      ),
                      const SizedBox(height: 8),
                      if (cart.isEmpty)
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: const Color(0xFF1D1D1A),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: Colors.white12),
                          ),
                          child: const Text(
                            'Customer bag is currently empty — they may be browsing the catalogue.',
                            style: TextStyle(color: Color(0xFFA69F92), fontSize: 13),
                          ),
                        )
                      else
                        ...cart.map((raw) {
                          final it = raw is Map ? raw : const {};
                          final qty = it['qty'] ?? it['quantity'] ?? 1;
                          final price = it['unit_price'] ?? it['price'] ?? 0;
                          final meta = [it['color'], it['size']].where((e) => (e ?? '').toString().isNotEmpty).join(' · ');
                          return Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: const Color(0xFF1D1D1A),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: BrandTheme.gold.withValues(alpha: 0.25)),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (it['title'] ?? 'Item').toString(),
                                        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14),
                                      ),
                                      if (meta.isNotEmpty)
                                        Text(meta, style: const TextStyle(color: Color(0xFFA69F92), fontSize: 12)),
                                    ],
                                  ),
                                ),
                                Text(
                                  '×$qty  ₹$price',
                                  style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w800, fontSize: 14),
                                ),
                              ],
                            ),
                          );
                        }),

                      const SizedBox(height: 16),
                      const Text(
                        'LIVE CUSTOMER ACTIVITY',
                        style: TextStyle(color: BrandTheme.gold, fontSize: 11.5, fontWeight: FontWeight.w800, letterSpacing: 1.5),
                      ),
                      const SizedBox(height: 8),
                      if (acts.isEmpty)
                        const Text('Waiting for activity updates...', style: TextStyle(color: Colors.white54, fontSize: 12.5))
                      else
                        ...acts.take(10).map((raw) {
                          final a = raw is Map ? raw : const {};
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 6),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Icon(Icons.bolt, size: 15, color: BrandTheme.gold),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    (a['label'] ?? '').toString(),
                                    style: const TextStyle(color: Colors.white70, fontSize: 12.5),
                                  ),
                                ),
                              ],
                            ),
                          );
                        }),
                    ],
                  ),
                ),

                // Bottom Call Action Bar
                Container(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                  decoration: const BoxDecoration(color: Color(0xFF1A1A18)),
                  child: isRinging
                      ? Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: [
                            _CircleBtn(
                              icon: Icons.call_end,
                              label: 'Decline',
                              color: Colors.redAccent,
                              onTap: () async {
                                await StaffCallService.rejectIncomingCall();
                                if (mounted) Navigator.of(context).pop();
                              },
                            ),
                            _CircleBtn(
                              icon: Icons.call,
                              label: 'Accept Call',
                              color: Colors.green,
                              onTap: () async {
                                await StaffCallService.acceptIncomingCall();
                              },
                            ),
                          ],
                        )
                      : Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: [
                            ValueListenableBuilder<bool>(
                              valueListenable: StaffCallService.muted,
                              builder: (_, isMuted, __) => _CircleBtn(
                                icon: isMuted ? Icons.mic_off : Icons.mic,
                                label: isMuted ? 'Unmute' : 'Mute',
                                color: isMuted ? Colors.amber.shade800 : Colors.white24,
                                onTap: StaffCallService.toggleMute,
                              ),
                            ),
                            ValueListenableBuilder<bool>(
                              valueListenable: StaffCallService.speakerOn,
                              builder: (_, spk, __) => _CircleBtn(
                                icon: spk ? Icons.volume_up : Icons.hearing,
                                label: spk ? 'Speaker' : 'Earpiece',
                                color: spk ? BrandTheme.gold : Colors.white24,
                                onTap: StaffCallService.toggleSpeaker,
                              ),
                            ),
                            _CircleBtn(
                              icon: Icons.call_end,
                              label: 'End Call',
                              color: Colors.redAccent,
                              onTap: () async {
                                await StaffCallService.endActiveCall();
                                if (mounted) Navigator.of(context).pop();
                              },
                            ),
                          ],
                        ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _CircleBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _CircleBtn({required this.icon, required this.label, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(99),
          child: Container(
            width: 66,
            height: 66,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            child: Icon(icon, color: Colors.white, size: 30),
          ),
        ),
        const SizedBox(height: 6),
        Text(label, style: const TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w600)),
      ],
    );
  }
}
