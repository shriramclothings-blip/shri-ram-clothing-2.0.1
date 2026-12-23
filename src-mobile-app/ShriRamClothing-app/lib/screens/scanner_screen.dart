import 'dart:io';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';
import 'id_card_scanner_screen.dart';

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
      if ('${res['type']}' == 'id_card') {
        final d = (res['data'] as Map?)?.cast<String, dynamic>() ?? {};
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            fullscreenDialog: true,
            builder: (_) => IdCardVerificationResultScreen(
              scannedCode: code,
              payload: {
                'indicator_color': res['indicatorColor'] ?? 'RED',
                'status_label': res['statusLabel'] ?? 'INVALID',
                'message': d['message'] ?? '',
                'verification_ref': d['verificationRef'] ?? '',
                'verified_at': d['verifiedAt'] ?? '',
                'sensitive_fields_included': d['employee']?['phone'] != null || d['employee']?['email'] != null,
                'employee': d['employee'],
                'card': d,
              },
            ),
          ),
        );
      } else {
        await Navigator.of(context).push<void>(
          MaterialPageRoute(
            fullscreenDialog: true,
            builder: (_) => _DetailedScanResultScreen(rawCode: code, result: res),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      _dialogOpen = false;
      _busy = false;
      _lastCodeAt = DateTime.now();
      if (mounted && widget.isActive) {
        await _controller.start().catchError((_) {});
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null ||
        !user.hasAny(['mobile.scan', 'erp.manage_orders', 'erp.manage_inventory', 'erp.manage_pos'])) {
      return const AccessDeniedView(feature: 'QR & Barcode Verification');
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Universal Scan & Verify'),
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
                      width: 238,
                      height: 238,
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
                        color: Colors.black.withValues(alpha: 0.72),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Text(
                        'Scan Shipping Labels, Package QRs, AWBs, Invoices, Orders, Product IDs or Size Barcodes',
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
                      labelText: 'Code: AWB / Label / PKG / Invoice / Order / SKU / Barcode',
                      prefixIcon: Icon(Icons.qr_code_2, color: BrandTheme.goldMuted),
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

class _DetailedScanResultScreen extends StatefulWidget {
  final String rawCode;
  final Map<String, dynamic> result;

  const _DetailedScanResultScreen({required this.rawCode, required this.result});

  @override
  State<_DetailedScanResultScreen> createState() => _DetailedScanResultScreenState();
}

class _DetailedScanResultScreenState extends State<_DetailedScanResultScreen> {
  bool _actionBusy = false;

  Future<void> _downloadLabelPdf(int labelId, String code) async {
    setState(() => _actionBusy = true);
    try {
      final bytes = await ApiClient.downloadPortalPdfBytes('/shipping/labels/$labelId/pdf');
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/ShippingLabel-${code.replaceAll(RegExp(r"[^a-zA-Z0-9_-]"), "_")}.pdf');
      await f.writeAsBytes(bytes, flush: true);
      await Share.shareXFiles([XFile(f.path, mimeType: 'application/pdf')], text: 'Shipping Label $code');
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _downloadInvoicePdf(int dbOrderId, String invoiceNum) async {
    setState(() => _actionBusy = true);
    try {
      final bytes = await ApiClient.downloadPdfBytes('/invoices/$dbOrderId/pdf');
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/Invoice-${invoiceNum.replaceAll(RegExp(r"[^a-zA-Z0-9_-]"), "_")}.pdf');
      await f.writeAsBytes(bytes, flush: true);
      await Share.shareXFiles([XFile(f.path, mimeType: 'application/pdf')], text: 'Invoice $invoiceNum');
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _updateOrderStatus(int dbOrderId, String status) async {
    setState(() => _actionBusy = true);
    try {
      await ApiClient.patch('/orders/$dbOrderId', {'status': status});
      ApiClient.refreshTick.value++;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Order updated to ${BrandTheme.statusLabel(status)}')),
      );
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final res = widget.result;
    final status = '${res['verificationStatus'] ?? (res['valid'] == true ? 'genuine' : 'not_found')}';
    final type = '${res['type'] ?? 'unknown'}';
    final data = (res['data'] as Map?)?.cast<String, dynamic>() ?? {};

    final (IconData icon, Color color, String badge) = switch (status) {
      'genuine' => (Icons.verified_rounded, BrandTheme.emerald, 'GENUINE ${type.replaceAll("_", " ").toUpperCase()}'),
      'cancelled' => (Icons.cancel_rounded, BrandTheme.crimson, 'CANCELLED ${type.replaceAll("_", " ").toUpperCase()}'),
      'refunded' => (Icons.assignment_return_rounded, BrandTheme.amber, 'REFUNDED ${type.replaceAll("_", " ").toUpperCase()}'),
      _ => (Icons.gpp_bad_rounded, BrandTheme.crimson, 'NOT FOUND IN RECORDS'),
    };

    return Scaffold(
      appBar: AppBar(
        title: Text(switch (type) {
          'shipping_label' => 'Shipping Label Details',
          'invoice' => 'Invoice Verification',
          'order' => 'Order Details',
          'product' => 'Product & Variant Details',
          _ => 'Code Verification',
        }),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 32),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: color.withValues(alpha: 0.55), width: 1.5),
            ),
            child: Column(
              children: [
                Icon(icon, color: color, size: 50),
                const SizedBox(height: 8),
                StatusPill(label: badge, color: color),
                const SizedBox(height: 8),
                Text(
                  status == 'genuine'
                      ? 'Verified Against Central Database'
                      : status == 'not_found'
                          ? 'Unrecognised QR / Barcode'
                          : 'Record Status: ${BrandTheme.statusLabel(status)}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 16.5, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(
                  'Scanned Input: ${widget.rawCode}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: BrandTheme.textMuted, fontSize: 11.5),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          if (type == 'shipping_label') ..._buildShippingLabelDetails(data),
          if (type == 'invoice' || type == 'order') ..._buildOrderInvoiceDetails(type, data),
          if (type == 'product') ..._buildProductDetails(data),
          if (type == 'unknown') _buildUnknownDetails(data),
          const SizedBox(height: 18),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: BrandTheme.gold,
              foregroundColor: BrandTheme.bg,
              minimumSize: const Size.fromHeight(48),
            ),
            onPressed: () => Navigator.pop(context),
            icon: const Icon(Icons.qr_code_scanner_rounded),
            label: const Text('Scan Next Code', style: TextStyle(fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }

  List<Widget> _buildShippingLabelDetails(Map<String, dynamic> d) {
    final items = ((d['items'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final timeline = ((d['timeline'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final labelId = (d['labelId'] as num?)?.toInt();
    final dbOrderId = (d['dbOrderId'] as num?)?.toInt();

    return [
      _sectionCard('SHIPPING LABEL & COURIER', [
        _kv('Label Code', d['labelCode']),
        _kv('AWB / Tracking #', d['awbNumber']),
        _kv('Courier', d['courierName']),
        _kv('Label Status', d['labelStatus']),
        _kv('Shipment Status', BrandTheme.statusLabel(d['shipmentStatus']?.toString())),
        _kv('Print Count', '${d['printCount'] ?? 0} prints'),
        _kv('Warehouse', d['warehouse']),
        _kv('Label Size', d['preset']),
      ]),
      _sectionCard('PACKAGE SPECIFICATIONS', [
        _kv('Package Code', d['packageCode']),
        _kv('Box Slot', d['packageSlot']),
        _kv('Weight', d['weightKg'] != null ? '${d['weightKg']} kg' : null),
        _kv('Dimensions', d['dimensionsCm']),
        _kv('Packed At', d['packedAt'] != null ? BrandTheme.formatDateTime(d['packedAt'].toString()) : null),
        _kv('Shipped At', d['shippedAt'] != null ? BrandTheme.formatDateTime(d['shippedAt'].toString()) : null),
        _kv('Delivered At', d['deliveredAt'] != null ? BrandTheme.formatDateTime(d['deliveredAt'].toString()) : null),
      ]),
      _sectionCard('ORDER, BILLING & CONSIGNEE', [
        _kv('Order Number', d['orderNumber']),
        _kv('Invoice Number', d['invoiceNumber']),
        _kv('Customer Name', d['customer']),
        _kv('Phone', d['phone']),
        _kv('Email', d['email']),
        _kv('Delivery Address', d['shippingAddress']),
        _kv('Payment', '${d['paymentMethod'] ?? 'N/A'} (${BrandTheme.statusLabel(d['paymentStatus']?.toString())})'),
        _kv('Order Total', BrandTheme.formatInr(d['total'] as num?)),
      ]),
      if (items.isNotEmpty) _itemsSection('PACKED ITEMS (${items.length})', items),
      if (timeline.isNotEmpty)
        _sectionCard(
          'FULFILMENT TIMELINE',
          timeline
              .map((t) => _kv(
                    BrandTheme.statusLabel('${t['stage'] ?? ''}'),
                    [
                      if (t['stage_at'] != null) BrandTheme.formatDateTime('${t['stage_at']}'),
                      if (t['location'] != null) '${t['location']}',
                      if (t['notes'] != null) '${t['notes']}',
                    ].join(' · '),
                  ))
              .toList(),
        ),
      if (labelId != null || dbOrderId != null)
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (labelId != null)
              FilledButton.tonalIcon(
                onPressed: _actionBusy ? null : () => _downloadLabelPdf(labelId, '${d['labelCode'] ?? labelId}'),
                icon: const Icon(Icons.picture_as_pdf_outlined, color: BrandTheme.gold),
                label: const Text('Label PDF & Share'),
              ),
            if (dbOrderId != null && ApiClient.currentUser?.hasAny(['erp.manage_orders']) == true) ...[
              OutlinedButton.icon(
                onPressed: _actionBusy ? null : () => _updateOrderStatus(dbOrderId, 'shipped'),
                icon: const Icon(Icons.local_shipping_outlined, size: 17, color: BrandTheme.gold),
                label: const Text('Mark Shipped'),
              ),
              OutlinedButton.icon(
                onPressed: _actionBusy ? null : () => _updateOrderStatus(dbOrderId, 'delivered'),
                icon: const Icon(Icons.done_all, size: 17, color: BrandTheme.emerald),
                label: const Text('Mark Delivered'),
              ),
            ],
          ],
        ),
    ];
  }

  List<Widget> _buildOrderInvoiceDetails(String type, Map<String, dynamic> d) {
    final items = ((d['items'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final downloads = ((d['recentDownloads'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final dbOrderId = (d['dbOrderId'] as num?)?.toInt();

    return [
      _sectionCard(type == 'invoice' ? 'INVOICE & BILLING DETAILS' : 'ORDER DETAILS', [
        _kv('Invoice Number', d['invoiceNumber']),
        _kv('Order / Bill #', d['orderNumber']),
        _kv('Sales Channel', d['channel']),
        _kv('Store / Counter', d['counterName'] ?? d['storeName']),
        _kv('Billing Counter Addr', d['billingCounterAddress']),
        _kv('Order Status', BrandTheme.statusLabel('${d['orderStatus'] ?? ''}')),
        _kv('Fulfilment Stage', BrandTheme.statusLabel('${d['fulfilmentStage'] ?? ''}')),
        _kv('Payment', '${d['paymentMethod'] ?? 'N/A'} (${BrandTheme.statusLabel('${d['paymentStatus'] ?? ''}')})'),
        _kv('Courier / Tracking', [d['courierName'], d['trackingId']].where((e) => e != null && '$e'.isNotEmpty).join(' · ')),
        _kv('Date', (d['issuedAt'] ?? d['createdAt']) != null
            ? BrandTheme.formatDateTime('${d['issuedAt'] ?? d['createdAt']}')
            : null),
      ]),
      _sectionCard('CUSTOMER & SHIPPING', [
        _kv('Customer', d['customer']),
        _kv('Phone', d['phone']),
        _kv('Email', d['email']),
        _kv('Address', d['shippingAddress']),
      ]),
      _sectionCard('PAYMENT BREAKDOWN', [
        if (d['subtotal'] != null) _kv('Subtotal', BrandTheme.formatInr(d['subtotal'] as num?)),
        if ((d['discount'] as num? ?? 0) > 0) _kv('Discount', '-${BrandTheme.formatInr(d['discount'] as num?)}'),
        if ((d['deliveryCharge'] as num? ?? 0) > 0)
          _kv('Delivery Charge', BrandTheme.formatInr(d['deliveryCharge'] as num?)),
        _kv('Grand Total', BrandTheme.formatInr(d['total'] as num?)),
      ]),
      if (items.isNotEmpty) _itemsSection('ITEMS (${items.length})', items),
      if (downloads.isNotEmpty)
        _sectionCard(
          'INVOICE DOWNLOAD AUDIT (${d['downloads'] ?? downloads.length})',
          downloads
              .map((dl) => _kv(
                    '${dl['customer'] ?? 'Customer'} (${dl['type'] ?? 'pdf'})',
                    dl['downloaded_at'] != null ? BrandTheme.formatDateTime('${dl['downloaded_at']}') : '-',
                  ))
              .toList(),
        ),
      if (dbOrderId != null)
        FilledButton.tonalIcon(
          onPressed: _actionBusy
              ? null
              : () => _downloadInvoicePdf(dbOrderId, '${d['invoiceNumber'] ?? d['orderNumber'] ?? dbOrderId}'),
          icon: const Icon(Icons.picture_as_pdf_outlined, color: BrandTheme.gold),
          label: const Text('Download / Share Invoice PDF'),
        ),
    ];
  }

  List<Widget> _buildProductDetails(Map<String, dynamic> d) {
    final variants = ((d['variants'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final sell = (d['sellingPrice'] ?? d['price']) as num? ?? 0;
    final mrp = (d['mrp'] as num?) ?? sell;
    final discPct = (d['discountPercent'] as num?)?.toDouble() ?? 0;

    return [
      if (d['imageUrl'] != null && '${d['imageUrl']}'.isNotEmpty)
        Container(
          height: 190,
          margin: const EdgeInsets.only(bottom: 12),
          decoration: BoxDecoration(
            color: BrandTheme.card,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: BrandTheme.border),
          ),
          clipBehavior: Clip.antiAlias,
          child: Image.network('${d['imageUrl']}', fit: BoxFit.cover),
        ),
      _sectionCard('MATCHED PRODUCT & VARIANT', [
        _kv('Product Name', d['name']),
        _kv('Category', d['category']),
        _kv('6-Char Product ID', d['productCode']),
        _kv('Matched SKU', d['sku']),
        _kv('Matched Barcode', d['barcode']),
        _kv('Matched Size', d['size']),
        _kv('Matched Colour', d['color']),
        _kv('Fabric / Fit', [d['fabric'], d['fitType']].where((e) => e != null && '$e'.isNotEmpty).join(' · ')),
        _kv('Selling Price', BrandTheme.formatInr(sell)),
        if (mrp > sell)
          _kv('MRP', '${BrandTheme.formatInr(mrp)} (${discPct.toStringAsFixed(0)}% OFF)'),
        _kv('Matched Variant Stock', '${d['stock'] ?? 0} units (${d['reservedStock'] ?? 0} reserved)'),
        _kv('Total Product Stock', '${d['totalProductStock'] ?? d['stock'] ?? 0} units across all variants'),
        _kv('Catalog Status', BrandTheme.statusLabel('${d['status'] ?? ''}')),
        if (d['description'] != null && '${d['description']}'.isNotEmpty) _kv('Description', d['description']),
      ]),
      if (variants.isNotEmpty)
        _sectionCard(
          'ALL COLOUR & SIZE VARIANTS (${variants.length})',
          variants.map((v) {
            final vSell = (v['sellingPrice'] ?? sell) as num;
            final vMrp = (v['mrp'] ?? mrp) as num;
            final vStock = (v['stock'] as num?)?.toInt() ?? 0;
            final priceText = vMrp > vSell
                ? '${BrandTheme.formatInr(vSell)} (MRP ${BrandTheme.formatInr(vMrp)})'
                : BrandTheme.formatInr(vSell);
            return Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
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
                        Text(
                          '${v['color'] ?? 'Default'} · Size ${v['size'] ?? 'Free'}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                        Text(
                          'SKU: ${v['sku'] ?? '-'} · Code: ${v['barcode'] ?? '-'}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11),
                        ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(priceText, style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 12.5)),
                      Text(
                        'Stock: $vStock',
                        style: TextStyle(
                          color: vStock > 0 ? BrandTheme.emerald : BrandTheme.crimson,
                          fontWeight: FontWeight.w600,
                          fontSize: 11.5,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            );
          }).toList(),
        ),
    ];
  }

  Widget _buildUnknownDetails(Map<String, dynamic> d) {
    return _sectionCard('NO MATCH IN SERVER RECORDS', [
      _kv('Message', d['message'] ?? 'This code does not match any active shipping label, invoice, order, or product.'),
      _kv('Supported Codes', 'Shipping Label QRs, Package/AWB barcodes, Invoice QRs, Order IDs, 6-char Product IDs, Variant SKUs & Size barcodes.'),
    ]);
  }

  Widget _itemsSection(String title, List<Map<String, dynamic>> items) {
    return _sectionCard(
      title,
      items
          .map((it) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(9),
                decoration: BoxDecoration(
                  color: BrandTheme.cardSoft,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: BrandTheme.border),
                ),
                child: Row(
                  children: [
                    if (it['imageUrl'] != null && '${it['imageUrl']}'.isNotEmpty)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(7),
                        child: Image.network('${it['imageUrl']}', width: 42, height: 42, fit: BoxFit.cover),
                      ),
                    if (it['imageUrl'] != null && '${it['imageUrl']}'.isNotEmpty) const SizedBox(width: 9),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${it['title'] ?? 'Item'}',
                              style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 13)),
                          Text(
                            [
                              if (it['color'] != null) '${it['color']}',
                              if (it['size'] != null) 'Size ${it['size']}',
                              if (it['sku'] != null) 'SKU: ${it['sku']}',
                            ].join(' · '),
                            style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5),
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text('Qty ${it['quantity'] ?? 1}',
                            style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 12, fontWeight: FontWeight.w600)),
                        Text(BrandTheme.formatInr((it['lineTotal'] ?? it['unitPrice']) as num?),
                            style: const TextStyle(color: BrandTheme.gold, fontSize: 12.5, fontWeight: FontWeight.w700)),
                      ],
                    ),
                  ],
                ),
              ))
          .toList(),
    );
  }

  Widget _sectionCard(String title, List<Widget> children) {
    final visible = children.where((w) => w is! SizedBox || (w.height ?? 1) > 0).toList();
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
          Text(
            title,
            style: const TextStyle(
              color: BrandTheme.goldMuted,
              fontSize: 11,
              fontWeight: FontWeight.w700,
              letterSpacing: 1.0,
            ),
          ),
          const SizedBox(height: 10),
          ...visible,
        ],
      ),
    );
  }

  Widget _kv(String label, dynamic value) {
    final text = value?.toString().trim() ?? '';
    if (text.isEmpty || text == 'null') return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 122,
            child: Text(label, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
          ),
          Expanded(
            child: Text(
              text,
              style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 13, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
