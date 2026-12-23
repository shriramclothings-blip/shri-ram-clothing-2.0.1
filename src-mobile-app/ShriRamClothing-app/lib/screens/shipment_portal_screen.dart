import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class ShipmentPortalScreen extends StatefulWidget {
  const ShipmentPortalScreen({super.key});

  @override
  State<ShipmentPortalScreen> createState() => _ShipmentPortalScreenState();
}

class _ShipmentPortalScreenState extends State<ShipmentPortalScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  final _searchCtrl = TextEditingController();
  Timer? _debounce;

  String _stage = '';
  bool _loading = true;
  bool _busy = false;
  String? _error;

  Map<String, dynamic> _dash = {};
  List<Map<String, dynamic>> _orders = [];
  List<Map<String, dynamic>> _presets = [];
  List<Map<String, dynamic>> _templates = [];
  List<Map<String, dynamic>> _printers = [];
  List<Map<String, dynamic>> _jobs = [];
  List<Map<String, dynamic>> _history = [];

  final Set<int> _selectedOrderIds = {};
  String _selectedPreset = 'standard_100x150';
  String _selectedTemplate = 'standard_ecommerce';
  int? _selectedPrinterId;
  bool _allowReprint = false;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 3, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final q = Uri.encodeQueryComponent(_searchCtrl.text.trim());
      final st = Uri.encodeQueryComponent(_stage);
      final results = await Future.wait([
        ApiClient.portalGet('/shipping/dashboard'),
        ApiClient.portalGet('/shipping/orders?page=1&limit=40&fulfilment_stage=$st&search=$q'),
        ApiClient.portalGet('/shipping/presets'),
        ApiClient.portalGet('/shipping/templates'),
        ApiClient.portalGet('/shipping/printers'),
        ApiClient.portalGet('/shipping/print-jobs?limit=40'),
        ApiClient.portalGet('/shipping/print-history?limit=40'),
      ]);
      if (!mounted) return;
      final dashMap = Map<String, dynamic>.from(results[0] as Map);
      final ordMap = Map<String, dynamic>.from(results[1] as Map);
      final preMap = Map<String, dynamic>.from(results[2] as Map);
      final tplMap = Map<String, dynamic>.from(results[3] as Map);
      final prtMap = Map<String, dynamic>.from(results[4] as Map);
      final jobMap = Map<String, dynamic>.from(results[5] as Map);
      final histMap = Map<String, dynamic>.from(results[6] as Map);

      setState(() {
        _dash = Map<String, dynamic>.from((dashMap['data'] ?? dashMap) as Map);
        _orders = ((ordMap['orders'] as List?) ?? const []).cast<Map<String, dynamic>>();
        _presets = ((preMap['presets'] as List?) ?? const []).cast<Map<String, dynamic>>();
        _templates = ((tplMap['templates'] as List?) ?? const []).cast<Map<String, dynamic>>();
        _printers = ((prtMap['printers'] as List?) ?? const []).cast<Map<String, dynamic>>();
        _jobs = ((jobMap['jobs'] as List?) ?? const []).cast<Map<String, dynamic>>();
        _history = ((histMap['history'] as List?) ?? const []).cast<Map<String, dynamic>>();
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _remotePrintOrder(Map<String, dynamic> order, {String? templateOverride, String? presetOverride}) async {
    setState(() => _busy = true);
    try {
      final packages = (order['packages'] as List?) ?? const [];
      final pkgId = packages.isNotEmpty ? (packages.first['id'] as num?)?.toInt() : null;
      final res = await ApiClient.portalPost('/shipping/labels/generate', {
        'order_id': order['id'],
        'package_id': pkgId,
        'preset_code': presetOverride ?? _selectedPreset,
        'template_key': templateOverride ?? _selectedTemplate,
        'enqueue_print': true,
        'printer_id': _selectedPrinterId,
        'print_mode': (order['latest_label']?['print_count'] ?? 0) > 0 ? 'reprint' : 'manual',
      }) as Map<String, dynamic>;

      await _load();
      if (!mounted) return;
      final jobCode = res['print_job']?['job_code'] ?? 'QUEUED';
      final printerName = res['print_job']?['printer_name'] ?? 'Connected POS Printer';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Sent ($jobCode) to $printerName')),
      );
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _bulkPrintSelected({bool qrOnly = false}) async {
    if (_selectedOrderIds.isEmpty) return;
    setState(() => _busy = true);
    try {
      final res = await ApiClient.portalPost('/shipping/print-jobs/bulk-enqueue', {
        'order_ids': _selectedOrderIds.toList(),
        'preset_code': qrOnly && _selectedPreset == 'standard_100x150' ? 'qr_square_75x75' : _selectedPreset,
        'template_key': qrOnly ? 'qr_only' : _selectedTemplate,
        'printer_id': _selectedPrinterId,
        'allow_reprint': _allowReprint,
      }) as Map<String, dynamic>;
      _selectedOrderIds.clear();
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Queued ${res['queued'] ?? 0} job(s) to POS Printer (${res['failed'] ?? 0} skipped)')),
        );
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _retryPrintJob(int jobId) async {
    setState(() => _busy = true);
    try {
      await ApiClient.portalPost('/shipping/print-jobs/$jobId/retry', {});
      await _load();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Print job re-queued for POS')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _activePrinterLabel() {
    if (_selectedPrinterId == null) return 'Auto POS Printer';
    final found = _printers.where((p) => (p['id'] as num?)?.toInt() == _selectedPrinterId).toList();
    if (found.isEmpty) return 'Auto POS Printer';
    return '${found.first['printer_name']} (${found.first['status'] ?? 'online'})';
  }

  Future<void> _openPrintConfigSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: BrandTheme.bgElevated,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (c) => StatefulBuilder(
        builder: (c, setSht) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 22),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Label Format, Size & Remote POS Printer',
                      style: TextStyle(color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: _templates.any((t) => t['template_key'] == _selectedTemplate) ? _selectedTemplate : null,
                    decoration: const InputDecoration(labelText: 'Label Template Style'),
                    dropdownColor: BrandTheme.card,
                    items: _templates
                        .map((t) => DropdownMenuItem(
                              value: '${t['template_key']}',
                              child: Text('${t['name']}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v == null) return;
                      setSht(() => _selectedTemplate = v);
                      setState(() => _selectedTemplate = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    value: _presets.any((p) => p['code'] == _selectedPreset) ? _selectedPreset : null,
                    decoration: const InputDecoration(labelText: 'Physical Label Size (All Sizes Supported)'),
                    dropdownColor: BrandTheme.card,
                    items: _presets
                        .map((p) => DropdownMenuItem(
                              value: '${p['code']}',
                              child: Text('${p['label']}', style: const TextStyle(fontSize: 13)),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v == null) return;
                      setSht(() => _selectedPreset = v);
                      setState(() => _selectedPreset = v);
                    },
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<int?>(
                    value: _selectedPrinterId,
                    decoration: const InputDecoration(labelText: 'Target Connected POS Printer'),
                    dropdownColor: BrandTheme.card,
                    items: [
                      const DropdownMenuItem<int?>(value: null, child: Text('Auto-Select Online POS Printer')),
                      ..._printers.map((p) => DropdownMenuItem<int?>(
                            value: (p['id'] as num?)?.toInt(),
                            child: Text(
                              '${p['printer_name']} · ${p['device_code'] ?? ''} (${p['status'] ?? 'online'})',
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 13),
                            ),
                          )),
                    ],
                    onChanged: (v) {
                      setSht(() => _selectedPrinterId = v);
                      setState(() => _selectedPrinterId = v);
                    },
                  ),
                  const SizedBox(height: 8),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _allowReprint,
                    activeColor: BrandTheme.gold,
                    title: const Text('Allow Reprinting Already-Printed Labels', style: TextStyle(fontSize: 13)),
                    onChanged: (v) {
                      setSht(() => _allowReprint = v ?? false);
                      setState(() => _allowReprint = v ?? false);
                    },
                  ),
                  const SizedBox(height: 10),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg, minimumSize: const Size.fromHeight(44)),
                    onPressed: () => Navigator.pop(c),
                    child: const Text('Apply Print Settings', style: TextStyle(fontWeight: FontWeight.w700)),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['erp.manage_orders', 'mobile.scan', 'erp.manage_pos'])) {
      return const AccessDeniedView(feature: 'Shipment Portal');
    }

    final ordStats = (_dash['orders'] as Map?)?.cast<String, dynamic>() ?? {};
    final printQ = (_dash['print_queue'] as Map?)?.cast<String, dynamic>() ?? {};
    final prtStats = (_dash['printers'] as Map?)?.cast<String, dynamic>() ?? {};

    return Scaffold(
      appBar: AppBar(
        title: const Text('Shipment & Remote Print'),
        actions: [
          IconButton(icon: const Icon(Icons.tune, color: BrandTheme.gold), tooltip: 'Label Size & POS Printer', onPressed: _openPrintConfigSheet),
          IconButton(icon: const Icon(Icons.refresh, color: BrandTheme.gold), onPressed: _load),
        ],
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: BrandTheme.gold,
          labelColor: BrandTheme.gold,
          unselectedLabelColor: BrandTheme.textSecondary,
          tabs: [
            Tab(text: 'Orders (${_orders.length})'),
            Tab(text: 'Print Queue (${printQ['queue_pending'] ?? 0})'),
            Tab(text: 'POS Printers (${prtStats['online_printers'] ?? _printers.length})'),
          ],
        ),
      ),
      body: Column(
        children: [
          const OfflineBanner(),
          // Active Remote Print Settings Pill
          InkWell(
            onTap: _openPrintConfigSheet,
            child: Container(
              margin: const EdgeInsets.fromLTRB(14, 6, 14, 4),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: BrandTheme.cardSoft,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: BrandTheme.border),
              ),
              child: Row(
                children: [
                  const Icon(Icons.print_outlined, size: 17, color: BrandTheme.gold),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      '$_selectedPreset · ${_selectedTemplate == 'qr_only' ? 'QR Code Only' : _selectedTemplate} · ${_activePrinterLabel()}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 11.5, fontWeight: FontWeight.w600),
                    ),
                  ),
                  const Text('Change', style: TextStyle(color: BrandTheme.gold, fontSize: 11.5, fontWeight: FontWeight.w700)),
                ],
              ),
            ),
          ),
          Expanded(
            child: TabBarView(
              controller: _tabs,
              children: [
                _buildOrdersTab(ordStats, printQ),
                _buildQueueTab(),
                _buildPrintersTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOrdersTab(Map<String, dynamic> ordStats, Map<String, dynamic> printQ) {
    return Column(
      children: [
        SizedBox(
          height: 68,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(14, 4, 14, 6),
            children: [
              _statBadge('Pending Verify', ordStats['pending_verification'] ?? 0, BrandTheme.amber),
              _statBadge('Picking', ordStats['picking_in_progress'] ?? 0, BrandTheme.gold),
              _statBadge('Packed', ordStats['packed_orders'] ?? 0, BrandTheme.emerald),
              _statBadge('Labels Printed', ordStats['label_printed'] ?? 0, BrandTheme.emerald),
              _statBadge('Ready Dispatch', ordStats['ready_for_dispatch'] ?? 0, BrandTheme.emerald),
              _statBadge('Dispatched', ordStats['dispatched'] ?? 0, BrandTheme.emerald),
              _statBadge('Print Queue', printQ['queue_pending'] ?? 0, BrandTheme.gold),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 6),
          child: TextField(
            controller: _searchCtrl,
            decoration: const InputDecoration(
              hintText: 'Search Order #, Customer, Mobile, PIN or AWB...',
              prefixIcon: Icon(Icons.search, color: BrandTheme.goldMuted),
            ),
            onChanged: (_) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 350), _load);
            },
          ),
        ),
        SizedBox(
          height: 36,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            children: [
              for (final f in [
                ('', 'All'),
                ('order_received', 'Received'),
                ('verified', 'Verified'),
                ('picking_in_progress', 'Picking'),
                ('packed', 'Packed'),
                ('label_generated', 'Label Ready'),
                ('label_printed', 'Printed'),
                ('ready_for_dispatch', 'Ready Dispatch'),
                ('dispatched', 'Dispatched'),
                ('delivered', 'Delivered'),
              ]) ...[
                ChoiceChip(
                  label: Text(f.$2),
                  selected: _stage == f.$1,
                  selectedColor: BrandTheme.gold,
                  labelStyle: TextStyle(
                    color: _stage == f.$1 ? BrandTheme.bg : BrandTheme.textPrimary,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                  onSelected: (_) {
                    _stage = f.$1;
                    _load();
                  },
                ),
                const SizedBox(width: 6),
              ],
            ],
          ),
        ),
        if (_selectedOrderIds.isNotEmpty)
          Container(
            margin: const EdgeInsets.fromLTRB(14, 6, 14, 2),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: BrandTheme.gold.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: BrandTheme.gold.withValues(alpha: 0.5)),
            ),
            child: Row(
              children: [
                Text('${_selectedOrderIds.length} selected', style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 12.5)),
                const Spacer(),
                TextButton.icon(
                  onPressed: _busy ? null : () => _bulkPrintSelected(qrOnly: false),
                  icon: const Icon(Icons.print, size: 16, color: BrandTheme.gold),
                  label: const Text('Print POS', style: TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700)),
                ),
                TextButton.icon(
                  onPressed: _busy ? null : () => _bulkPrintSelected(qrOnly: true),
                  icon: const Icon(Icons.qr_code_2, size: 16, color: BrandTheme.emerald),
                  label: const Text('QR-Only POS', style: TextStyle(color: BrandTheme.emerald, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
        const SizedBox(height: 6),
        Expanded(child: _buildList()),
      ],
    );
  }

  Widget _statBadge(String label, dynamic count, Color color) {
    return Container(
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: BrandTheme.card,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: BrandTheme.border),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$count', style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 15)),
          Text(label, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 10.5)),
        ],
      ),
    );
  }

  Widget _buildList() {
    if (_loading && _orders.isEmpty) return const LoadingStateView(message: 'Loading shipments...');
    if (_error != null && _orders.isEmpty) return ErrorStateView(error: _error!, onRetry: _load);
    if (_orders.isEmpty) {
      return const EmptyStateView(
        icon: Icons.local_shipping_outlined,
        title: 'No Orders in Stage',
        subtitle: 'No online shipments match your current filter.',
      );
    }

    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
        itemCount: _orders.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          final o = _orders[idx];
          final oid = (o['id'] as num).toInt();
          final checked = _selectedOrderIds.contains(oid);
          final stage = '${o['fulfilment_stage'] ?? o['status'] ?? 'pending'}';
          final lbl = (o['latest_label'] as Map?)?.cast<String, dynamic>();
          return InkWell(
            onTap: () => _openFulfilmentWorkflow(o),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: checked ? BrandTheme.gold : BrandTheme.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Checkbox(
                        value: checked,
                        activeColor: BrandTheme.gold,
                        visualDensity: VisualDensity.compact,
                        onChanged: (v) => setState(() {
                          if (v == true) {
                            _selectedOrderIds.add(oid);
                          } else {
                            _selectedOrderIds.remove(oid);
                          }
                        }),
                      ),
                      Expanded(
                        child: Text(
                          '#${o['order_id']} · ${o['full_name']}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 14),
                        ),
                      ),
                      StatusPill(label: BrandTheme.statusLabel(stage), color: BrandTheme.statusColor(stage)),
                    ],
                  ),
                  Padding(
                    padding: const EdgeInsets.only(left: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${o['city'] ?? ''}, ${o['state'] ?? ''} ${o['pincode'] ?? ''} · ${o['unit_count'] ?? o['item_count'] ?? 1} items · ${BrandTheme.formatInr(o['total'] as num?)}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                lbl != null
                                    ? 'Label: ${lbl['label_code']} (${lbl['print_count'] ?? 0} prints)'
                                    : (o['awb_number'] != null ? 'AWB: ${o['awb_number']}' : 'Open workflow to pack & print'),
                                style: TextStyle(
                                  color: lbl != null ? BrandTheme.emerald : BrandTheme.textMuted,
                                  fontSize: 11.5,
                                ),
                              ),
                            ),
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              onPressed: _busy ? null : () => _remotePrintOrder(o),
                              icon: const Icon(Icons.print, size: 14, color: BrandTheme.gold),
                              label: const Text('POS Print', style: TextStyle(fontSize: 11)),
                            ),
                            const SizedBox(width: 6),
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              onPressed: _busy ? null : () => _remotePrintOrder(o, templateOverride: 'qr_only', presetOverride: _selectedPreset == 'standard_100x150' ? 'qr_square_75x75' : _selectedPreset),
                              icon: const Icon(Icons.qr_code_2, size: 14, color: BrandTheme.emerald),
                              label: const Text('QR Only', style: TextStyle(fontSize: 11, color: BrandTheme.emerald)),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildQueueTab() {
    if (_loading && _jobs.isEmpty && _history.isEmpty) {
      return const LoadingStateView(message: 'Loading remote print queue...');
    }
    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 8, 14, 24),
        children: [
          Text('ACTIVE & RECENT PRINT JOBS (${_jobs.length})',
              style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
          const SizedBox(height: 8),
          if (_jobs.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 20),
              child: Text('No remote print jobs queued yet.', style: TextStyle(color: BrandTheme.textSecondary)),
            )
          else
            for (final j in _jobs)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: BrandTheme.card,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: BrandTheme.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${j['job_code']} · #${j['order_code'] ?? j['order_id']}',
                            style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 13.5),
                          ),
                        ),
                        StatusPill(
                          label: BrandTheme.statusLabel('${j['status']}'),
                          color: BrandTheme.statusColor('${j['status']}'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${j['label_code'] ?? '-'} · ${j['width_mm']}×${j['height_mm']} mm · Printer: ${j['printer_name'] ?? j['device_code'] ?? 'Auto POS'}',
                      style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                    ),
                    if (j['error_message'] != null && '${j['error_message']}'.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text('${j['error_message']}', style: const TextStyle(color: BrandTheme.crimson, fontSize: 11.5)),
                      ),
                    if (j['status'] == 'failed')
                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton.icon(
                          onPressed: _busy ? null : () => _retryPrintJob((j['id'] as num).toInt()),
                          icon: const Icon(Icons.refresh, size: 15, color: BrandTheme.gold),
                          label: const Text('Retry Print', style: TextStyle(color: BrandTheme.gold)),
                        ),
                      ),
                  ],
                ),
              ),
          const SizedBox(height: 16),
          Text('PRINT HISTORY LEDGER (${_history.length})',
              style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
          const SizedBox(height: 8),
          for (final h in _history.take(20))
            Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: BrandTheme.cardSoft,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: BrandTheme.border),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${h['order_code'] ?? '-'} · ${h['label_code'] ?? '-'} (${h['print_mode'] ?? 'manual'})',
                            style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600)),
                        Text(
                          '${h['printer_name'] ?? 'POS Printer'} · ${h['detail'] ?? ''}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5),
                        ),
                      ],
                    ),
                  ),
                  StatusPill(
                    label: BrandTheme.statusLabel('${h['status']}'),
                    color: BrandTheme.statusColor('${h['status']}'),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildPrintersTab() {
    if (_loading && _printers.isEmpty) {
      return const LoadingStateView(message: 'Loading synced Desktop POS printers...');
    }
    if (_printers.isEmpty) {
      return const EmptyStateView(
        icon: Icons.print_disabled_outlined,
        title: 'No POS Printers Synced Yet',
        subtitle: 'Open Desktop POS -> Shipping & Labels -> Detect & Sync Printers to connect thermal printers for remote printing.',
      );
    }
    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.all(14),
        itemCount: _printers.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          final p = _printers[idx];
          final pid = (p['id'] as num?)?.toInt();
          final selected = _selectedPrinterId == pid;
          final isOnline = p['status'] == 'online' || p['device_online'] == true;
          final presets = ((p['supported_presets'] as List?) ?? const []).join(', ');
          return InkWell(
            onTap: () => setState(() => _selectedPrinterId = selected ? null : pid),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(13),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: selected ? BrandTheme.gold : BrandTheme.border, width: selected ? 1.5 : 1),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${p['printer_name']}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 14.5),
                        ),
                      ),
                      StatusPill(label: isOnline ? 'Online' : '${p['status'] ?? 'Offline'}', color: isOnline ? BrandTheme.emerald : BrandTheme.amber),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text('POS Terminal: ${p['device_code'] ?? '-'} · ${p['driver_name'] ?? 'Thermal Spooler'}',
                      style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                  if (presets.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 3),
                      child: Text('Sizes: $presets', style: const TextStyle(color: BrandTheme.textMuted, fontSize: 11)),
                    ),
                  const SizedBox(height: 6),
                  Text(
                    selected ? 'Selected as Target Remote Printer (Tap to set Auto)' : 'Tap to target this printer for remote prints',
                    style: TextStyle(color: selected ? BrandTheme.gold : BrandTheme.goldMuted, fontSize: 11.5, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _openFulfilmentWorkflow(Map<String, dynamic> summary) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => _OrderFulfilmentScreen(
          orderId: '${summary['id']}',
          orderCode: '${summary['order_id']}',
          presets: _presets,
          templates: _templates,
          printers: _printers,
          initialPreset: _selectedPreset,
          initialTemplate: _selectedTemplate,
          initialPrinterId: _selectedPrinterId,
        ),
      ),
    );
    _load();
  }
}

class _OrderFulfilmentScreen extends StatefulWidget {
  final String orderId;
  final String orderCode;
  final List<Map<String, dynamic>> presets;
  final List<Map<String, dynamic>> templates;
  final List<Map<String, dynamic>> printers;
  final String initialPreset;
  final String initialTemplate;
  final int? initialPrinterId;

  const _OrderFulfilmentScreen({
    required this.orderId,
    required this.orderCode,
    required this.presets,
    required this.templates,
    required this.printers,
    required this.initialPreset,
    required this.initialTemplate,
    required this.initialPrinterId,
  });

  @override
  State<_OrderFulfilmentScreen> createState() => _OrderFulfilmentScreenState();
}

class _OrderFulfilmentScreenState extends State<_OrderFulfilmentScreen> {
  final _weightCtrl = TextEditingController(text: '0.5');
  final _lenCtrl = TextEditingController(text: '25');
  final _widCtrl = TextEditingController(text: '20');
  final _htCtrl = TextEditingController(text: '6');
  final _courierCtrl = TextEditingController();
  final _awbCtrl = TextEditingController();
  final _scanCtrl = TextEditingController();
  final _customWCtrl = TextEditingController();
  final _customHCtrl = TextEditingController();

  late String _presetCode;
  late String _templateKey;
  int? _printerId;
  int _copies = 1;
  bool _useCustomSize = false;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  Map<String, dynamic> _detail = {};

  @override
  void initState() {
    super.initState();
    _presetCode = widget.initialPreset;
    _templateKey = widget.initialTemplate;
    _printerId = widget.initialPrinterId;
    _loadDetail();
  }

  @override
  void dispose() {
    _weightCtrl.dispose();
    _lenCtrl.dispose();
    _widCtrl.dispose();
    _htCtrl.dispose();
    _courierCtrl.dispose();
    _awbCtrl.dispose();
    _scanCtrl.dispose();
    _customWCtrl.dispose();
    _customHCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadDetail() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final raw = await ApiClient.portalGet('/shipping/orders/${widget.orderId}') as Map<String, dynamic>;
      if (!mounted) return;
      // Backend returns { success: true, data: { order, items, picking_items, packages, shipment, labels, print_jobs } }
      final payload = (raw['data'] is Map) ? Map<String, dynamic>.from(raw['data'] as Map) : raw;
      final ord = (payload['order'] as Map?)?.cast<String, dynamic>() ?? {};
      final ship = (payload['shipment'] as Map?)?.cast<String, dynamic>() ?? {};
      _courierCtrl.text = '${ship['courier_name'] ?? ord['courier_name'] ?? 'Delhivery'}';
      _awbCtrl.text = '${ship['tracking_number'] ?? ord['tracking_id'] ?? ''}';
      setState(() {
        _detail = payload;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _verifyOrder(String status) async {
    setState(() => _busy = true);
    try {
      await ApiClient.portalPost('/shipping/orders/${widget.orderId}/verify', {
        'verification_status': status,
        'verification_notes': 'Verified via mobile Shipment Portal',
      });
      await _loadDetail();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Order marked $status')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _scanPickBarcode(String code) async {
    if (code.trim().isEmpty) return;
    setState(() => _busy = true);
    try {
      await ApiClient.portalPost('/shipping/orders/${widget.orderId}/picking/scan', {
        'scanned_code': code.trim(),
        'qty': 1,
      });
      _scanCtrl.clear();
      await _loadDetail();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Item picked!')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cameraScanPick() async {
    final code = await showDialog<String>(
      context: context,
      builder: (c) => Dialog(
        backgroundColor: BrandTheme.bg,
        child: SizedBox(
          height: 350,
          child: Column(
            children: [
              AppBar(
                title: const Text('Scan Product Barcode'),
                automaticallyImplyLeading: false,
                actions: [IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(c))],
              ),
              Expanded(
                child: MobileScanner(
                  onDetect: (cap) {
                    final v = cap.barcodes.firstOrNull?.rawValue;
                    if (v != null && v.trim().isNotEmpty) Navigator.pop(c, v.trim());
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (code != null) await _scanPickBarcode(code);
  }

  Map<String, dynamic> _labelSizingPayload({String? overrideTemplateKey, String? overridePreset}) {
    final tpl = overrideTemplateKey ?? _templateKey;
    final w = _useCustomSize ? double.tryParse(_customWCtrl.text.trim()) : null;
    final h = _useCustomSize ? double.tryParse(_customHCtrl.text.trim()) : null;
    return {
      'template_key': tpl,
      'preset_code': _useCustomSize ? null : (overridePreset ?? _presetCode),
      if (w != null && w >= 25) 'width_mm': w,
      if (h != null && h >= 20) 'height_mm': h,
    };
  }

  Future<void> _packAndGenerateLabel({bool enqueuePrint = false, String? overrideTemplate}) async {
    setState(() => _busy = true);
    try {
      final sizing = _labelSizingPayload(overrideTemplateKey: overrideTemplate);
      await ApiClient.portalPost('/shipping/orders/${widget.orderId}/packages', {
        'weight_kg': double.tryParse(_weightCtrl.text.trim()) ?? 0.5,
        'length_cm': double.tryParse(_lenCtrl.text.trim()) ?? 25,
        'width_cm': double.tryParse(_widCtrl.text.trim()) ?? 20,
        'height_cm': double.tryParse(_htCtrl.text.trim()) ?? 6,
        'mark_packed': true,
        'generate_label': true,
        ...sizing,
      });
      if (enqueuePrint) {
        await ApiClient.portalPost('/shipping/print-jobs/enqueue', {
          'order_id': (_detail['order']?['id'] as num?)?.toInt() ?? int.tryParse(widget.orderId),
          ...sizing,
          'printer_id': _printerId,
          'print_mode': 'manual',
          'copies': _copies,
        });
      }
      await _loadDetail();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(enqueuePrint ? 'Packed & sent to POS Printer!' : 'Packed & Shipping Label generated!')),
        );
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _generateOrPrintLabel({bool enqueuePrint = false, String? overrideTemplate, bool downloadPdf = false}) async {
    setState(() => _busy = true);
    try {
      final packages = ((_detail['packages'] as List?) ?? const []);
      final pkgId = packages.isNotEmpty ? (packages.first['id'] as num?)?.toInt() : null;
      final sizing = _labelSizingPayload(overrideTemplateKey: overrideTemplate);

      final genRes = await ApiClient.portalPost('/shipping/labels/generate', {
        'order_id': (_detail['order']?['id'] as num?)?.toInt() ?? int.tryParse(widget.orderId),
        'package_id': pkgId,
        ...sizing,
        'enqueue_print': enqueuePrint,
        'printer_id': _printerId,
        'print_mode': 'manual',
        'copies': _copies,
      }) as Map<String, dynamic>;

      await _loadDetail();
      final label = genRes['label'] as Map?;
      if (downloadPdf && label != null && label['id'] != null) {
        await _downloadLabelPdf((label['id'] as num).toInt(), '${label['label_code'] ?? widget.orderCode}');
      } else if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              enqueuePrint
                  ? 'Sent ${label?['label_code'] ?? 'Label'} to ${genRes['print_job']?['printer_name'] ?? 'POS Printer'}'
                  : 'Generated ${label?['label_code'] ?? 'Shipping Label'} (${label?['width_mm']}×${label?['height_mm']} mm)',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _downloadLabelPdf(int labelId, String code) async {
    setState(() => _busy = true);
    try {
      final bytes = await ApiClient.downloadPortalPdfBytes('/shipping/labels/$labelId/pdf');
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/ShippingLabel-${code.replaceAll(RegExp(r"[^a-zA-Z0-9_-]"), "_")}.pdf');
      await f.writeAsBytes(bytes, flush: true);
      await Share.shareXFiles([XFile(f.path, mimeType: 'application/pdf')], text: 'Shipping Label $code');
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _enqueueExistingLabelPrint(int labelId, {bool isReprint = false}) async {
    setState(() => _busy = true);
    try {
      final res = await ApiClient.portalPost('/shipping/print-jobs/enqueue', {
        'label_id': labelId,
        'printer_id': _printerId,
        'print_mode': isReprint ? 'reprint' : 'manual',
        'copies': _copies,
      }) as Map<String, dynamic>;
      await _loadDetail();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Queued (${res['job']?['job_code'] ?? 'OK'}) on ${res['job']?['printer_name'] ?? 'POS Printer'}')),
        );
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _updateDispatch(String stage) async {
    setState(() => _busy = true);
    try {
      await ApiClient.portalPost('/shipping/orders/${widget.orderId}/dispatch', {
        'stage': stage,
        'courier_name': _courierCtrl.text.trim(),
        'tracking_number': _awbCtrl.text.trim(),
      });
      await _loadDetail();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Stage updated to ${BrandTheme.statusLabel(stage)}')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ord = (_detail['order'] as Map?)?.cast<String, dynamic>() ?? {};
    final picking = ((_detail['picking_items'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final items = ((_detail['items'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final labels = ((_detail['labels'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final packages = ((_detail['packages'] as List?) ?? const []).cast<Map<String, dynamic>>();

    return Scaffold(
      appBar: AppBar(title: Text('Fulfilment #${widget.orderCode}')),
      body: _loading
          ? const LoadingStateView(message: 'Loading fulfilment workflow...')
          : _error != null
              ? ErrorStateView(error: _error!, onRetry: _loadDetail)
              : ListView(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                  children: [
                    _card('CONSIGNEE & ORDER', [
                      Text('${ord['full_name'] ?? '-'} · ${ord['mobile'] ?? ''}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 4),
                      Text('${ord['address'] ?? ''}, ${ord['city'] ?? ''}, ${ord['state'] ?? ''} - ${ord['pincode'] ?? ''}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          StatusPill(label: 'Stage: ${BrandTheme.statusLabel('${ord['fulfilment_stage'] ?? 'pending'}')}', color: BrandTheme.gold),
                          StatusPill(label: 'Verify: ${BrandTheme.statusLabel('${ord['verification_status'] ?? 'pending'}')}', color: BrandTheme.emerald),
                          StatusPill(label: BrandTheme.formatInr(ord['total'] as num?), color: BrandTheme.gold),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: FilledButton(
                              style: FilledButton.styleFrom(backgroundColor: BrandTheme.emerald, foregroundColor: Colors.white),
                              onPressed: _busy ? null : () => _verifyOrder('verified'),
                              child: const Text('Verify Order'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          OutlinedButton(
                            onPressed: _busy ? null : () => _verifyOrder('flagged'),
                            child: const Text('Flag Issue'),
                          ),
                        ],
                      ),
                    ]),
                    _card('BARCODE PICKING', [
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _scanCtrl,
                              decoration: const InputDecoration(labelText: 'SKU / Product Barcode'),
                              onSubmitted: _scanPickBarcode,
                            ),
                          ),
                          const SizedBox(width: 8),
                          IconButton.filled(
                            style: IconButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                            onPressed: _busy ? null : _cameraScanPick,
                            icon: const Icon(Icons.qr_code_scanner),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      for (final it in (picking.isNotEmpty ? picking : items))
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          title: Text('${it['expected_title'] ?? it['title'] ?? 'Item'} (${it['expected_size'] ?? it['size'] ?? 'Free'})',
                              style: const TextStyle(fontSize: 13)),
                          subtitle: Text(
                            'SKU: ${it['expected_sku'] ?? it['sku'] ?? it['resolved_sku'] ?? '-'} · Code: ${it['expected_barcode'] ?? it['barcode'] ?? it['resolved_barcode'] ?? '-'}',
                            style: const TextStyle(fontSize: 11.5, color: BrandTheme.textSecondary),
                          ),
                          trailing: TextButton(
                            onPressed: _busy
                                ? null
                                : () => _scanPickBarcode('${it['expected_barcode'] ?? it['barcode'] ?? it['resolved_barcode'] ?? it['expected_sku'] ?? it['sku'] ?? ''}'),
                            child: Text('Pick ${it['picked_qty'] ?? 0}/${it['ordered_qty'] ?? it['quantity'] ?? 1}',
                                style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700)),
                          ),
                        ),
                    ]),
                    _card('PACKING (${packages.length} PKG)', [
                      Row(
                        children: [
                          Expanded(child: TextField(controller: _weightCtrl, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Wt (kg)'))),
                          const SizedBox(width: 6),
                          Expanded(child: TextField(controller: _lenCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'L (cm)'))),
                          const SizedBox(width: 6),
                          Expanded(child: TextField(controller: _widCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'W (cm)'))),
                          const SizedBox(width: 6),
                          Expanded(child: TextField(controller: _htCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'H (cm)'))),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _busy ? null : () => _packAndGenerateLabel(enqueuePrint: false),
                              icon: const Icon(Icons.inventory_2_outlined, size: 17, color: BrandTheme.gold),
                              label: const Text('Pack & Label'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                              onPressed: _busy ? null : () => _packAndGenerateLabel(enqueuePrint: true),
                              icon: const Icon(Icons.print, size: 17),
                              label: const Text('Pack & Print POS'),
                            ),
                          ),
                        ],
                      ),
                    ]),
                    _card('LABEL SIZE, QR-ONLY & REMOTE POS PRINTING', [
                      DropdownButtonFormField<String>(
                        value: widget.templates.any((t) => t['template_key'] == _templateKey) ? _templateKey : null,
                        decoration: const InputDecoration(labelText: 'Label Template'),
                        dropdownColor: BrandTheme.card,
                        items: widget.templates
                            .map((t) => DropdownMenuItem(value: '${t['template_key']}', child: Text('${t['name']}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13))))
                            .toList(),
                        onChanged: (v) => setState(() => _templateKey = v ?? _templateKey),
                      ),
                      const SizedBox(height: 8),
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        value: _useCustomSize,
                        activeColor: BrandTheme.gold,
                        title: const Text('Custom Label Dimensions (mm)', style: TextStyle(fontSize: 13)),
                        onChanged: (v) => setState(() => _useCustomSize = v ?? false),
                      ),
                      if (_useCustomSize)
                        Row(
                          children: [
                            Expanded(child: TextField(controller: _customWCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Width (mm)'))),
                            const SizedBox(width: 8),
                            Expanded(child: TextField(controller: _customHCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Height (mm)'))),
                          ],
                        )
                      else
                        DropdownButtonFormField<String>(
                          value: widget.presets.any((p) => p['code'] == _presetCode) ? _presetCode : null,
                          decoration: const InputDecoration(labelText: 'Label Size Preset'),
                          dropdownColor: BrandTheme.card,
                          items: widget.presets
                              .map((p) => DropdownMenuItem(value: '${p['code']}', child: Text('${p['label']}', style: const TextStyle(fontSize: 13))))
                              .toList(),
                          onChanged: (v) => setState(() => _presetCode = v ?? _presetCode),
                        ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            flex: 3,
                            child: DropdownButtonFormField<int?>(
                              value: _printerId,
                              decoration: const InputDecoration(labelText: 'POS Printer'),
                              dropdownColor: BrandTheme.card,
                              items: [
                                const DropdownMenuItem<int?>(value: null, child: Text('Auto POS Printer')),
                                ...widget.printers.map((p) => DropdownMenuItem<int?>(
                                      value: (p['id'] as num?)?.toInt(),
                                      child: Text('${p['printer_name']} (${p['status']})', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
                                    )),
                              ],
                              onChanged: (v) => setState(() => _printerId = v),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: DropdownButtonFormField<int>(
                              value: _copies,
                              decoration: const InputDecoration(labelText: 'Copies'),
                              dropdownColor: BrandTheme.card,
                              items: [1, 2, 3, 4, 5].map((n) => DropdownMenuItem(value: n, child: Text('$n'))).toList(),
                              onChanged: (v) => setState(() => _copies = v ?? 1),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          FilledButton.icon(
                            style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                            onPressed: _busy ? null : () => _generateOrPrintLabel(enqueuePrint: true),
                            icon: const Icon(Icons.print, size: 16),
                            label: const Text('Print on POS'),
                          ),
                          FilledButton.icon(
                            style: FilledButton.styleFrom(backgroundColor: BrandTheme.emerald, foregroundColor: Colors.white),
                            onPressed: _busy ? null : () => _generateOrPrintLabel(enqueuePrint: true, overrideTemplate: 'qr_only'),
                            icon: const Icon(Icons.qr_code_2, size: 16),
                            label: const Text('Print Only QR on POS'),
                          ),
                          OutlinedButton.icon(
                            onPressed: _busy ? null : () => _generateOrPrintLabel(enqueuePrint: false, overrideTemplate: 'qr_only', downloadPdf: true),
                            icon: const Icon(Icons.qr_code_2, size: 16, color: BrandTheme.emerald),
                            label: const Text('QR-Only PDF'),
                          ),
                          OutlinedButton.icon(
                            onPressed: _busy ? null : () => _generateOrPrintLabel(enqueuePrint: false, downloadPdf: true),
                            icon: const Icon(Icons.picture_as_pdf_outlined, size: 16, color: BrandTheme.gold),
                            label: const Text('Label PDF'),
                          ),
                        ],
                      ),
                      if (labels.isNotEmpty) ...[
                        const Divider(color: BrandTheme.border, height: 22),
                        for (final l in labels)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 6),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${l['label_code']} (${l['width_mm']}×${l['height_mm']} mm)',
                                        style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 12.5),
                                      ),
                                      Text(
                                        '${l['template_name'] ?? l['preset_code']} · ${l['status']} (${l['print_count'] ?? 0} prints)',
                                        style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11),
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.picture_as_pdf_outlined, color: BrandTheme.gold),
                                  tooltip: 'Download & Share PDF',
                                  onPressed: _busy ? null : () => _downloadLabelPdf((l['id'] as num).toInt(), '${l['label_code']}'),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.print_outlined, color: BrandTheme.gold),
                                  tooltip: 'Print on POS Printer',
                                  onPressed: _busy ? null : () => _enqueueExistingLabelPrint((l['id'] as num).toInt(), isReprint: (l['print_count'] ?? 0) > 0),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ]),
                    _card('DISPATCH & TRACKING', [
                      TextField(controller: _courierCtrl, decoration: const InputDecoration(labelText: 'Courier Partner')),
                      const SizedBox(height: 8),
                      TextField(controller: _awbCtrl, decoration: const InputDecoration(labelText: 'AWB / Tracking Number')),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _busy ? null : () => _updateDispatch('ready_for_dispatch'),
                              child: const Text('Ready Dispatch'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton(
                              style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                              onPressed: _busy ? null : () => _updateDispatch('dispatched'),
                              child: const Text('Mark Dispatched'),
                            ),
                          ),
                        ],
                      ),
                    ]),
                  ],
                ),
    );
  }

  Widget _card(String title, List<Widget> children) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: BrandTheme.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: BrandTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
          const SizedBox(height: 10),
          ...children,
        ],
      ),
    );
  }
}
