import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class IdCardScannerScreen extends StatefulWidget {
  const IdCardScannerScreen({super.key});

  @override
  State<IdCardScannerScreen> createState() => _IdCardScannerScreenState();
}

class _IdCardScannerScreenState extends State<IdCardScannerScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  static const _cacheKey = 'src_cached_id_cards_v1';
  final _storage = const FlutterSecureStorage();
  final _manualCtrl = TextEditingController();
  final _histSearchCtrl = TextEditingController();

  late final TabController _tabs;
  late final MobileScannerController _cam;

  bool _torchOn = false;
  bool _busy = false;
  bool _resultOpen = false;
  String? _lastCode;
  DateTime? _lastCodeAt;

  List<Map<String, dynamic>> _logs = [];
  bool _logsLoading = true;
  String _logsError = '';
  String _colorFilter = 'ALL';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _tabs = TabController(length: 2, vsync: this);
    _cam = MobileScannerController(
      detectionSpeed: DetectionSpeed.normal,
      facing: CameraFacing.back,
      autoStart: true,
    );
    _tabs.addListener(() {
      if (!mounted) return;
      if (_tabs.index == 0 && !_resultOpen) {
        _cam.start().catchError((_) {});
      } else {
        _cam.stop().catchError((_) {});
        if (_tabs.index == 1) _loadHistory();
      }
    });
    _loadHistory();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!mounted) return;
    if (state == AppLifecycleState.inactive || state == AppLifecycleState.paused) {
      _cam.stop().catchError((_) {});
    } else if (state == AppLifecycleState.resumed && _tabs.index == 0 && !_resultOpen) {
      _cam.start().catchError((_) {});
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tabs.dispose();
    _manualCtrl.dispose();
    _histSearchCtrl.dispose();
    _cam.dispose();
    super.dispose();
  }

  Future<void> _cacheVerification(String code, Map<String, dynamic> payload) async {
    try {
      final raw = await _storage.read(key: _cacheKey);
      final Map<String, dynamic> cache = raw != null ? jsonDecode(raw) as Map<String, dynamic> : {};
      final cardNo = payload['card']?['card_number']?.toString();
      final barcode = payload['card']?['barcode_value']?.toString();
      final entry = {
        ...payload,
        'cached_at': DateTime.now().toIso8601String(),
      };
      cache[code.toUpperCase()] = entry;
      if (cardNo != null) cache[cardNo.toUpperCase()] = entry;
      if (barcode != null) cache[barcode.toUpperCase()] = entry;
      // Keep cache bounded
      if (cache.length > 40) {
        final firstKey = cache.keys.first;
        cache.remove(firstKey);
      }
      await _storage.write(key: _cacheKey, value: jsonEncode(cache));
    } catch (_) {}
  }

  Future<Map<String, dynamic>?> _readCached(String code) async {
    try {
      final raw = await _storage.read(key: _cacheKey);
      if (raw == null) return null;
      final cache = jsonDecode(raw) as Map<String, dynamic>;
      final hit = cache[code.trim().toUpperCase()];
      if (hit is Map) return Map<String, dynamic>.from(hit);
    } catch (_) {}
    return null;
  }

  Future<void> _verifyIdCode(String raw, {bool fromCamera = false}) async {
    final code = raw.trim();
    if (code.isEmpty || _busy || _resultOpen) return;

    if (fromCamera &&
        _lastCode == code &&
        _lastCodeAt != null &&
        DateTime.now().difference(_lastCodeAt!) < const Duration(seconds: 4)) {
      return;
    }

    setState(() {
      _busy = true;
      _lastCode = code;
      _lastCodeAt = DateTime.now();
    });
    await _cam.stop().catchError((_) {});

    try {
      final bool isBarcodeStyle =
          !code.contains('/verify/') && RegExp(r'^[A-Z0-9-]{4,24}$', caseSensitive: false).hasMatch(code);

      final res = isBarcodeStyle
          ? await ApiClient.portalPost('/api/v1/id-cards/verify/barcode', {
              'barcode': code,
              'source_platform': 'android_app',
            })
          : await ApiClient.portalPost('/api/v1/id-cards/verify/qr', {
              'code': code,
              'source_platform': 'android_app',
            });

      final payload = Map<String, dynamic>.from(res as Map);
      await _cacheVerification(code, payload);
      if (!mounted) return;

      _resultOpen = true;
      await Navigator.of(context).push<void>(
        MaterialPageRoute(
          fullscreenDialog: true,
          builder: (_) => IdCardVerificationResultScreen(
            scannedCode: code,
            payload: payload,
            isOfflineCached: false,
          ),
        ),
      );
      _loadHistory();
    } on ApiException catch (e) {
      if (e.isOffline) {
        final cached = await _readCached(code);
        if (!mounted) return;
        if (cached != null) {
          _resultOpen = true;
          await Navigator.of(context).push<void>(
            MaterialPageRoute(
              fullscreenDialog: true,
              builder: (_) => IdCardVerificationResultScreen(
                scannedCode: code,
                payload: cached,
                isOfflineCached: true,
              ),
            ),
          );
          return;
        }
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      _resultOpen = false;
      _lastCodeAt = DateTime.now();
      if (mounted) {
        setState(() => _busy = false);
        if (_tabs.index == 0) await _cam.start().catchError((_) {});
      }
    }
  }

  Future<void> _loadHistory() async {
    setState(() {
      _logsLoading = true;
      _logsError = '';
    });
    try {
      final qs = StringBuffer('/api/v1/id-cards/verification-logs?limit=80');
      if (_colorFilter != 'ALL') qs.write('&indicator_color=$_colorFilter');
      if (_histSearchCtrl.text.trim().isNotEmpty) {
        qs.write('&search=${Uri.encodeQueryComponent(_histSearchCtrl.text.trim())}');
      }
      final res = await ApiClient.portalGet(qs.toString()) as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _logs = ((res['logs'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      });
    } catch (e) {
      if (mounted) setState(() => _logsError = '$e');
    } finally {
      if (mounted) setState(() => _logsLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null ||
        !user.hasAny(['id_cards.verify', 'id_cards.view', 'mobile.scan', 'erp.manage_users', 'erp.manage_pos'])) {
      return Scaffold(
        appBar: AppBar(title: const Text('ID Card Scanner')),
        body: const AccessDeniedView(feature: 'Employee ID Card Scanner'),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('ID Card Scanner'),
        actions: [
          if (_tabs.index == 0)
            IconButton(
              icon: Icon(_torchOn ? Icons.flash_on : Icons.flash_off, color: BrandTheme.gold),
              onPressed: () async {
                await _cam.toggleTorch();
                setState(() => _torchOn = !_torchOn);
              },
            ),
        ],
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: BrandTheme.gold,
          labelColor: BrandTheme.gold,
          unselectedLabelColor: BrandTheme.textSecondary,
          tabs: const [
            Tab(icon: Icon(Icons.qr_code_scanner), text: 'Scanner'),
            Tab(icon: Icon(Icons.history), text: 'Verification History'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          _buildScannerTab(),
          _buildHistoryTab(),
        ],
      ),
    );
  }

  Widget _buildScannerTab() {
    return Column(
      children: [
        const OfflineBanner(),
        Expanded(
          child: Container(
            margin: const EdgeInsets.fromLTRB(14, 10, 14, 10),
            decoration: BoxDecoration(
              color: Colors.black,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: BrandTheme.borderStrong, width: 1.5),
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(
              fit: StackFit.expand,
              children: [
                MobileScanner(
                  controller: _cam,
                  onDetect: (capture) {
                    final code = capture.barcodes.firstOrNull?.rawValue;
                    if (code != null) _verifyIdCode(code, fromCamera: true);
                  },
                ),
                Center(
                  child: Container(
                    width: 235,
                    height: 235,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: BrandTheme.gold, width: 2.2),
                    ),
                  ),
                ),
                if (_busy)
                  Container(
                    color: Colors.black54,
                    child: const Center(
                      child: CircularProgressIndicator(color: BrandTheme.gold),
                    ),
                  ),
                Positioned(
                  bottom: 14,
                  left: 16,
                  right: 16,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.78),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Text(
                      'Point camera at Employee ID Card QR Code or Back Code-128 Barcode',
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
                    labelText: 'Card Number / Barcode (e.g. SRCL-00001) or Token',
                    prefixIcon: Icon(Icons.badge_outlined, color: BrandTheme.goldMuted),
                  ),
                  onSubmitted: (v) => _verifyIdCode(v),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                height: 52,
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                  onPressed: _busy ? null : () => _verifyIdCode(_manualCtrl.text),
                  child: const Text('Verify', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildHistoryTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 6),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _histSearchCtrl,
                  decoration: const InputDecoration(
                    hintText: 'Search card #, employee name, ref…',
                    prefixIcon: Icon(Icons.search, size: 18),
                    isDense: true,
                  ),
                  onSubmitted: (_) => _loadHistory(),
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                icon: const Icon(Icons.refresh, color: BrandTheme.gold),
                onPressed: _loadHistory,
              ),
            ],
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: Row(
            children: [
              for (final f in ['ALL', 'GREEN', 'ORANGE', 'RED'])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(
                      f == 'ALL'
                          ? 'All'
                          : f == 'GREEN'
                              ? 'Verified'
                              : f == 'ORANGE'
                                  ? 'Expired / Suspended'
                                  : 'Invalid / Revoked',
                      style: const TextStyle(fontSize: 11.5),
                    ),
                    selected: _colorFilter == f,
                    onSelected: (_) {
                      setState(() => _colorFilter = f);
                      _loadHistory();
                    },
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: _logsLoading
              ? const Center(child: CircularProgressIndicator(color: BrandTheme.gold))
              : _logsError.isNotEmpty
                  ? ErrorStateView(error: _logsError, onRetry: _loadHistory)
                  : _logs.isEmpty
                      ? const EmptyStateView(
                          icon: Icons.badge_outlined,
                          title: 'No ID Verifications Yet',
                          subtitle: 'Scanned QR and barcode checks appear here across Android, Web POS & Website.',
                        )
                      : RefreshIndicator(
                          color: BrandTheme.gold,
                          onRefresh: _loadHistory,
                          child: ListView.separated(
                            padding: const EdgeInsets.all(14),
                            itemCount: _logs.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 8),
                            itemBuilder: (_, idx) {
                              final l = _logs[idx];
                              final colorName = '${l['indicator_color'] ?? 'RED'}';
                              final col = colorName == 'GREEN'
                                  ? BrandTheme.emerald
                                  : colorName == 'ORANGE'
                                      ? BrandTheme.amber
                                      : BrandTheme.crimson;
                              final cardNo = '${l['card_number'] ?? l['scanned_code'] ?? '—'}';
                              final empName = '${l['employee_name'] ?? 'Unknown Employee'}';
                              final method = '${l['scan_method'] ?? 'qr'}'.toUpperCase();
                              final src = '${l['source_platform'] ?? 'android_app'}';
                              final result = '${l['verification_result'] ?? 'invalid'}'.toUpperCase();
                              return InkWell(
                                borderRadius: BorderRadius.circular(14),
                                onTap: cardNo != '—' ? () => _verifyIdCode(cardNo) : null,
                                child: Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: BrandTheme.card,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(color: BrandTheme.border),
                                  ),
                                  child: Row(
                                    children: [
                                      CircleAvatar(
                                        backgroundColor: col.withValues(alpha: 0.16),
                                        child: Icon(
                                          colorName == 'GREEN'
                                              ? Icons.verified_user
                                              : colorName == 'ORANGE'
                                                  ? Icons.warning_amber_rounded
                                                  : Icons.cancel_outlined,
                                          color: col,
                                          size: 20,
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(empName,
                                                style: const TextStyle(
                                                    color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 13.5)),
                                            Text('$cardNo · $method via $src',
                                                style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5)),
                                            Text(
                                              l['verified_at'] != null
                                                  ? DateTime.tryParse('${l['verified_at']}')?.toLocal().toString().slice(0, 16) ?? ''
                                                  : '',
                                              style: const TextStyle(color: BrandTheme.textMuted, fontSize: 10.5),
                                            ),
                                          ],
                                        ),
                                      ),
                                      StatusPill(label: result, color: col),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
        ),
      ],
    );
  }
}

extension _SafeStrSlice on String {
  String slice(int start, int end) => length >= end ? substring(start, end) : this;
}

class IdCardVerificationResultScreen extends StatelessWidget {
  final String scannedCode;
  final Map<String, dynamic> payload;
  final bool isOfflineCached;

  const IdCardVerificationResultScreen({
    super.key,
    required this.scannedCode,
    required this.payload,
    this.isOfflineCached = false,
  });

  String _fmtDate(dynamic v) {
    if (v == null) return '—';
    final dt = DateTime.tryParse('$v');
    if (dt == null) return '$v';
    return '${dt.day.toString().padLeft(2, '0')}/${dt.month.toString().padLeft(2, '0')}/${dt.year}';
  }

  @override
  Widget build(BuildContext context) {
    final indicator = '${payload['indicator_color'] ?? 'RED'}'.toUpperCase();
    final Color statusColor = isOfflineCached
        ? BrandTheme.amber
        : indicator == 'GREEN'
            ? BrandTheme.emerald
            : indicator == 'ORANGE'
                ? BrandTheme.amber
                : BrandTheme.crimson;

    final IconData statusIcon = isOfflineCached
        ? Icons.cloud_off_rounded
        : indicator == 'GREEN'
            ? Icons.verified_rounded
            : indicator == 'ORANGE'
                ? Icons.warning_amber_rounded
                : Icons.gpp_bad_rounded;

    final String statusLabel = isOfflineCached
        ? 'OFFLINE CACHE — NOT LIVE VERIFIED'
        : '${payload['status_label'] ?? 'INVALID'}';

    final emp = (payload['employee'] as Map?)?.cast<String, dynamic>();
    final card = (payload['card'] as Map?)?.cast<String, dynamic>();
    final photoUrl = emp?['photo_url']?.toString();
    final sensitive = payload['sensitive_fields_included'] == true;

    return Scaffold(
      appBar: AppBar(title: const Text('Employee ID Verification')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 28),
        children: [
          if (isOfflineCached)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: BrandTheme.amberSoft,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: BrandTheme.amber),
              ),
              child: const Row(
                children: [
                  Icon(Icons.wifi_off, color: BrandTheme.amber, size: 20),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'No live connection. Showing cached record only — NOT live verified against server.',
                      style: TextStyle(color: BrandTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                ],
              ),
            ),

          // Status Header Card
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: statusColor.withValues(alpha: 0.7), width: 1.6),
            ),
            child: Column(
              children: [
                Icon(statusIcon, color: statusColor, size: 54),
                const SizedBox(height: 8),
                StatusPill(label: statusLabel, color: statusColor),
                const SizedBox(height: 8),
                Text(
                  '${payload['message'] ?? 'Verification completed.'}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 13.5, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 4),
                Text(
                  'Scanned: $scannedCode',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: BrandTheme.textMuted, fontSize: 11),
                ),
              ],
            ),
          ),

          if (emp != null && card != null) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: BrandTheme.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          width: 72,
                          height: 84,
                          color: BrandTheme.cardSoft,
                          child: (photoUrl != null && photoUrl.isNotEmpty)
                              ? Image.network(photoUrl, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.person, size: 38, color: BrandTheme.gold))
                              : const Icon(Icons.person, size: 38, color: BrandTheme.gold),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${emp['full_name'] ?? 'Employee'}',
                                style: const TextStyle(
                                    color: BrandTheme.textPrimary, fontSize: 18, fontWeight: FontWeight.w800)),
                            const SizedBox(height: 2),
                            Text('${emp['designation'] ?? card['category_name'] ?? 'Staff'}',
                                style: const TextStyle(color: BrandTheme.gold, fontSize: 13.5, fontWeight: FontWeight.w600)),
                            const SizedBox(height: 4),
                            Text('${emp['department'] ?? 'Operations'} • ${emp['branch_name'] ?? 'Main Branch'}',
                                style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const Divider(color: BrandTheme.border, height: 24),
                  _kv('Company', '${emp['company_name'] ?? 'SHRI RAM CLOTHINGS'}'),
                  _kv('Employee ID', '${emp['employee_code'] ?? '—'}'),
                  _kv('ID Card Number', '${card['card_number'] ?? '—'}'),
                  _kv('Category', '${card['category_name'] ?? 'Employee ID'}'),
                  _kv('Issue Date', _fmtDate(card['issue_date'])),
                  _kv('Expiry Date', card['expiry_date'] != null ? _fmtDate(card['expiry_date']) : 'No Expiry'),
                ],
              ),
            ),

            if (sensitive) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: BrandTheme.cardSoft,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: BrandTheme.borderStrong),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('AUTHORIZED HR DETAILS',
                        style: TextStyle(color: BrandTheme.gold, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.2)),
                    const SizedBox(height: 8),
                    if (emp['phone'] != null) _kv('Mobile', '${emp['phone']}'),
                    if (emp['email'] != null) _kv('Email', '${emp['email']}'),
                    if (emp['blood_group'] != null) _kv('Blood Group', '${emp['blood_group']}'),
                    if (emp['emergency_contact'] != null) _kv('Emergency', '${emp['emergency_contact']}'),
                    if (emp['residential_address'] != null) _kv('Address', '${emp['residential_address']}'),
                  ],
                ),
              ),
            ],
          ],

          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: BrandTheme.bgElevated,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: BrandTheme.border),
            ),
            child: Column(
              children: [
                _kv('Verification Reference', '${payload['verification_ref'] ?? 'CACHE'}'),
                _kv('Timestamp', _fmtDate(payload['verified_at'])),
              ],
            ),
          ),

          const SizedBox(height: 18),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: BrandTheme.gold,
              foregroundColor: BrandTheme.bg,
              minimumSize: const Size.fromHeight(50),
            ),
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.qr_code_scanner_rounded),
            label: const Text('Scan Again', style: TextStyle(fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
  }

  Widget _kv(String k, String v) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3.5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 130,
            child: Text(k, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
          ),
          Expanded(
            child: Text(v, style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}
