import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class ScannerScreen extends StatefulWidget {
  final bool isActive;
  const ScannerScreen({super.key, required this.isActive});

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> with WidgetsBindingObserver {
  late final MobileScannerController _controller;
  final _manualCtrl = TextEditingController();

  bool _busy = false;
  bool _dialogOpen = false;
  bool _torchOn = false;
  String? _lastCode;
  DateTime? _lastCodeAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _controller = MobileScannerController(
      detectionSpeed: DetectionSpeed.normal,
      facing: CameraFacing.back,
      autoStart: widget.isActive,
    );
  }

  @override
  void didUpdateWidget(covariant ScannerScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isActive != oldWidget.isActive) {
      if (widget.isActive && !_dialogOpen) {
        _controller.start();
      } else {
        _controller.stop();
      }
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!mounted) return;
    if (state == AppLifecycleState.inactive || state == AppLifecycleState.paused) {
      _controller.stop();
    } else if (state == AppLifecycleState.resumed && widget.isActive && !_dialogOpen) {
      _controller.start();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _manualCtrl.dispose();
    _controller.dispose();
    super.dispose();
  }

  Future<void> _verifyCode(String raw, {bool fromCamera = false}) async {
    final code = raw.trim();
    if (code.isEmpty || _busy || _dialogOpen) return;

    // Prevent immediate re-open while the same barcode/QR stays inside camera view
    if (fromCamera &&
        _lastCode == code &&
        _lastCodeAt != null &&
        DateTime.now().difference(_lastCodeAt!) < const Duration(seconds: 4)) {
      return;
    }

    _busy = true;
    _lastCode = code;
    _lastCodeAt = DateTime.now();

    if (fromCamera) {
      await _controller.stop().catchError((_) {});
    }

    try {
      final res = await ApiClient.get('/scan?code=${Uri.encodeQueryComponent(code)}')
          as Map<String, dynamic>;
      if (!mounted) return;

      _dialogOpen = true;
      await _showVerificationDialog(res);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      _dialogOpen = false;
      _busy = false;
      _lastCodeAt = DateTime.now(); // Cooldown after modal dismissal
      if (mounted && widget.isActive) {
        await _controller.start().catchError((_) {});
      }
    }
  }

  Future<void> _showVerificationDialog(Map<String, dynamic> res) async {
    final status = '${res['verificationStatus'] ?? (res['valid'] == true ? 'genuine' : 'not_found')}';
    final type = '${res['type'] ?? 'unknown'}';
    final data = (res['data'] as Map?)?.cast<String, dynamic>() ?? {};

    final (IconData icon, Color color, String heading) = switch (status) {
      'genuine' => (Icons.verified_rounded, BrandTheme.emerald, 'GENUINE ${type.toUpperCase()}'),
      'cancelled' => (Icons.cancel_rounded, BrandTheme.crimson, 'CANCELLED ${type.toUpperCase()}'),
      'refunded' => (Icons.assignment_return_rounded, BrandTheme.amber, 'REFUNDED ${type.toUpperCase()}'),
      _ => (Icons.gpp_bad_rounded, BrandTheme.crimson, 'NOT FOUND IN RECORDS'),
    };

    String formatFieldName(String k) => k
        .replaceAllMapped(RegExp(r'([A-Z])'), (m) => ' ${m.group(0)}')
        .replaceAll('_', ' ')
        .trim()
        .split(' ')
        .map((w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1)}')
        .join(' ');

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (c) => AlertDialog(
        icon: Icon(icon, color: color, size: 54),
        title: Column(
          children: [
            StatusPill(label: heading, color: color),
            const SizedBox(height: 8),
            Text(
              status == 'genuine'
                  ? 'Verified by Server'
                  : status == 'not_found'
                      ? 'Unrecognized Code'
                      : 'Record Marked ${BrandTheme.statusLabel(status)}',
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
            ),
          ],
        ),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (final e in data.entries)
                if (e.value != null && '${e.value}'.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        SizedBox(
                          width: 112,
                          child: Text(
                            formatFieldName(e.key),
                            style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5),
                          ),
                        ),
                        Expanded(
                          child: Text(
                            e.key == 'total' || e.key == 'price'
                                ? BrandTheme.formatInr(num.tryParse('${e.value}') ?? 0)
                                : '${e.value}',
                            style: const TextStyle(
                                color: BrandTheme.textPrimary, fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
            ],
          ),
        ),
        actions: [
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
            onPressed: () => Navigator.pop(c),
            child: const Text('Scan Next Code'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['mobile.scan', 'erp.manage_orders', 'erp.manage_inventory', 'erp.manage_pos'])) {
      return const AccessDeniedView(feature: 'QR & Barcode Verification');
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Scan & Verify'),
        actions: [
          IconButton(
            icon: Icon(_torchOn ? Icons.flash_on : Icons.flash_off, color: BrandTheme.gold),
            tooltip: 'Toggle Flash',
            onPressed: () async {
              await _controller.toggleTorch();
              setState(() => _torchOn = !_torchOn);
            },
          ),
        ],
      ),
      body: Column(
        children: [
          const OfflineBanner(),
          Expanded(
            child: Container(
              margin: const EdgeInsets.fromLTRB(14, 6, 14, 10),
              decoration: BoxDecoration(
                color: Colors.black,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: BrandTheme.borderStrong, width: 1.5),
              ),
              clipBehavior: Clip.antiAlias,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  MobileScanner(
                    controller: _controller,
                    onDetect: (capture) {
                      final code = capture.barcodes.firstOrNull?.rawValue;
                      if (code != null) _verifyCode(code, fromCamera: true);
                    },
                  ),
                  Center(
                    child: Container(
                      width: 230,
                      height: 230,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: BrandTheme.gold, width: 2),
                      ),
                    ),
                  ),
                  Positioned(
                    bottom: 14,
                    left: 16,
                    right: 16,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.7),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Text(
                        'Point camera at any Invoice QR, Order Barcode, or Product Tag',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: BrandTheme.textPrimary, fontSize: 12),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 16),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _manualCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Or enter Invoice / Order / Product code',
                      prefixIcon: Icon(Icons.qr_code, color: BrandTheme.goldMuted),
                    ),
                    onSubmitted: (v) => _verifyCode(v),
                  ),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  height: 52,
                  child: FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                    onPressed: () => _verifyCode(_manualCtrl.text),
                    child: const Text('Verify', style: TextStyle(fontWeight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
