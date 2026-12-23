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

class _ShipmentPortalScreenState extends State<ShipmentPortalScreen> {
  final _searchCtrl = TextEditingController();
  Timer? _debounce;

  String _stage = '';
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _dash = {};
  List<Map<String, dynamic>> _orders = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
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
        ApiClient.portalGet('/shipping/orders?page=1&limit=30&fulfilment_stage=$st&search=$q'),
      ]);
      if (!mounted) return;
      final dashMap = Map<String, dynamic>.from(results[0] as Map);
      final ordMap = Map<String, dynamic>.from(results[1] as Map);
      setState(() {
        _dash = Map<String, dynamic>.from((dashMap['data'] ?? dashMap) as Map);
        _orders = ((ordMap['orders'] as List?) ?? const []).cast<Map<String, dynamic>>();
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

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['erp.manage_orders', 'mobile.scan', 'erp.manage_pos'])) {
      return const AccessDeniedView(feature: 'Shipment Portal');
    }

    final ordStats = (_dash['orders'] as Map?)?.cast<String, dynamic>() ?? {};
    final printQ = (_dash['print_queue'] as Map?)?.cast<String, dynamic>() ?? {};

    return Scaffold(
      appBar: AppBar(
        title: const Text('Shipment & Fulfilment'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh, color: BrandTheme.gold), onPressed: _load),
        ],
      ),
      body: Column(
        children: [
          const OfflineBanner(),
          SizedBox(
            height: 72,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(14, 4, 14, 8),
              children: [
                _statBadge('Pending Verify', ordStats['pending_verification'] ?? 0, BrandTheme.amber),
                _statBadge('Picking', ordStats['picking_in_progress'] ?? 0, BrandTheme.gold),
                _statBadge('Packed', ordStats['packed_orders'] ?? 0, BrandTheme.emerald),
                _statBadge('Label Pending', ordStats['printing_pending'] ?? 0, BrandTheme.goldMuted),
                _statBadge('Ready Dispatch', ordStats['ready_for_dispatch'] ?? 0, BrandTheme.emerald),
                _statBadge('Dispatched', ordStats['dispatched'] ?? 0, BrandTheme.emerald),
                _statBadge('Print Queue', printQ['queue_pending'] ?? 0, BrandTheme.gold),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 8),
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
          const SizedBox(height: 8),
          Expanded(child: _buildList()),
        ],
      ),
    );
  }

  Widget _statBadge(String label, dynamic count, Color color) {
    return Container(
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: BrandTheme.card,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: BrandTheme.border),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$count', style: TextStyle(color: color, fontWeight: FontWeight.w800, fontSize: 16)),
          Text(label, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 10.5)),
        ],
      ),
    );
  }

  Widget _buildList() {
    if (_loading) return const LoadingStateView(message: 'Loading shipments...');
    if (_error != null) return ErrorStateView(error: _error!, onRetry: _load);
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
          final stage = '${o['fulfilment_stage'] ?? o['status'] ?? 'pending'}';
          final lbl = (o['latest_label'] as Map?)?.cast<String, dynamic>();
          return InkWell(
            onTap: () => _openFulfilmentWorkflow(o),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(13),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: BrandTheme.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '#${o['order_id']} · ${o['full_name']}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 14.5),
                        ),
                      ),
                      StatusPill(label: BrandTheme.statusLabel(stage), color: BrandTheme.statusColor(stage)),
                    ],
                  ),
                  const SizedBox(height: 5),
                  Text(
                    '${o['city'] ?? ''}, ${o['state'] ?? ''} ${o['pincode'] ?? ''} · ${o['unit_count'] ?? o['item_count'] ?? 1} items',
                    style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Text(BrandTheme.formatInr(o['total'] as num?),
                          style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 14)),
                      const Spacer(),
                      if (lbl != null)
                        Text('Label: ${lbl['label_code']}', style: const TextStyle(color: BrandTheme.emerald, fontSize: 11.5))
                      else if (o['awb_number'] != null)
                        Text('AWB: ${o['awb_number']}', style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5)),
                    ],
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
        builder: (_) => _OrderFulfilmentScreen(orderId: '${summary['id']}', orderCode: '${summary['order_id']}'),
      ),
    );
    _load();
  }
}

class _OrderFulfilmentScreen extends StatefulWidget {
  final String orderId;
  final String orderCode;

  const _OrderFulfilmentScreen({required this.orderId, required this.orderCode});

  @override
  State<_OrderFulfilmentScreen> createState() => _OrderFulfilmentScreenState();
}

class _OrderFulfilmentScreenState extends State<_OrderFulfilmentScreen> {
  final _weightCtrl = TextEditingController(text: '0.5');
  final _courierCtrl = TextEditingController();
  final _awbCtrl = TextEditingController();
  final _scanCtrl = TextEditingController();

  bool _loading = true;
  bool _busy = false;
  String? _error;
  Map<String, dynamic> _detail = {};

  @override
  void initState() {
    super.initState();
    _loadDetail();
  }

  @override
  void dispose() {
    _weightCtrl.dispose();
    _courierCtrl.dispose();
    _awbCtrl.dispose();
    _scanCtrl.dispose();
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
      final ord = (raw['order'] as Map?)?.cast<String, dynamic>() ?? {};
      final ship = (raw['shipment'] as Map?)?.cast<String, dynamic>() ?? {};
      _courierCtrl.text = '${ship['courier_name'] ?? ord['courier_name'] ?? 'Delhivery'}';
      _awbCtrl.text = '${ship['tracking_number'] ?? ord['tracking_id'] ?? ''}';
      setState(() {
        _detail = raw;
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

  Future<void> _packAndGenerateLabel() async {
    setState(() => _busy = true);
    try {
      await ApiClient.portalPost('/shipping/orders/${widget.orderId}/packages', {
        'weight_kg': double.tryParse(_weightCtrl.text.trim()) ?? 0.5,
        'length_cm': 30,
        'width_cm': 22,
        'height_cm': 8,
        'mark_packed': true,
        'generate_label': true,
      });
      await _loadDetail();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Packed & Shipping Label generated!')));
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
      final f = File('${dir.path}/ShippingLabel-$code.pdf');
      await f.writeAsBytes(bytes, flush: true);
      await Share.shareXFiles([XFile(f.path, mimeType: 'application/pdf')], text: 'Shipping Label $code');
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _enqueueThermalPrint(int labelId) async {
    setState(() => _busy = true);
    try {
      await ApiClient.portalPost('/shipping/print-jobs', {'label_id': labelId, 'print_mode': 'thermal', 'copies': 1});
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Label queued for Desktop Thermal Printer!')));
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
                        children: [
                          StatusPill(label: 'Stage: ${BrandTheme.statusLabel('${ord['fulfilment_stage'] ?? 'pending'}')}', color: BrandTheme.gold),
                          StatusPill(label: 'Verify: ${BrandTheme.statusLabel('${ord['verification_status'] ?? 'pending'}')}', color: BrandTheme.emerald),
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
                          title: Text('${it['title'] ?? 'Item'} (${it['size'] ?? 'Free'})', style: const TextStyle(fontSize: 13)),
                          subtitle: Text('SKU: ${it['sku'] ?? it['resolved_sku'] ?? '-'} · Code: ${it['barcode'] ?? it['resolved_barcode'] ?? '-'}',
                              style: const TextStyle(fontSize: 11.5, color: BrandTheme.textSecondary)),
                          trailing: TextButton(
                            onPressed: _busy ? null : () => _scanPickBarcode('${it['barcode'] ?? it['resolved_barcode'] ?? it['sku'] ?? it['resolved_sku'] ?? ''}'),
                            child: Text('Pick ${it['picked_qty'] ?? 0}/${it['required_qty'] ?? it['quantity'] ?? 1}',
                                style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700)),
                          ),
                        ),
                    ]),
                    _card('PACKING & SHIPPING LABEL', [
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _weightCtrl,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              decoration: const InputDecoration(labelText: 'Package Weight (kg)'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          FilledButton.icon(
                            style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                            onPressed: _busy ? null : _packAndGenerateLabel,
                            icon: const Icon(Icons.inventory_2_outlined, size: 17),
                            label: const Text('Pack & Label'),
                          ),
                        ],
                      ),
                      if (labels.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        for (final l in labels)
                          Row(
                            children: [
                              Expanded(
                                child: Text('${l['label_code']} (${l['status']})',
                                    style: const TextStyle(color: BrandTheme.emerald, fontWeight: FontWeight.w600, fontSize: 13)),
                              ),
                              IconButton(
                                icon: const Icon(Icons.picture_as_pdf_outlined, color: BrandTheme.gold),
                                tooltip: 'Download Label PDF',
                                onPressed: _busy ? null : () => _downloadLabelPdf((l['id'] as num).toInt(), '${l['label_code']}'),
                              ),
                              IconButton(
                                icon: const Icon(Icons.print_outlined, color: BrandTheme.gold),
                                tooltip: 'Send to Desktop Printer',
                                onPressed: _busy ? null : () => _enqueueThermalPrint((l['id'] as num).toInt()),
                              ),
                            ],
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
