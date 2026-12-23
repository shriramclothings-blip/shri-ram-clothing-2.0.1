import 'dart:io';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class _PosCartLine {
  final int productId;
  final int variantId;
  final String title;
  final String? size;
  final String? color;
  final String? sku;
  final String? barcode;
  final String? imageUrl;
  final double catalogPrice;
  final double mrp;
  double customUnitPrice;
  int quantity;
  double lineDiscount;
  final int maxStock;

  _PosCartLine({
    required this.productId,
    required this.variantId,
    required this.title,
    required this.catalogPrice,
    required this.mrp,
    required this.customUnitPrice,
    required this.maxStock,
    this.size,
    this.color,
    this.sku,
    this.barcode,
    this.imageUrl,
    this.quantity = 1,
    this.lineDiscount = 0,
  });

  double get lineGross => customUnitPrice * quantity;
  double get lineTotal => (lineGross - lineDiscount).clamp(0, double.infinity);
}

class PosBillingScreen extends StatefulWidget {
  const PosBillingScreen({super.key});

  @override
  State<PosBillingScreen> createState() => _PosBillingScreenState();
}

class _PosBillingScreenState extends State<PosBillingScreen> {
  final _searchCtrl = TextEditingController();
  final _custNameCtrl = TextEditingController(text: 'Walk-in Customer');
  final _custPhoneCtrl = TextEditingController();
  final _custEmailCtrl = TextEditingController();
  final _billDiscountCtrl = TextEditingController(text: '0');
  final _cashRecCtrl = TextEditingController();
  final _utrCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();

  bool _loading = true;
  bool _checkingOut = false;
  String? _error;
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _holds = [];
  final List<_PosCartLine> _cart = [];
  String _paymentMethod = 'cash';
  bool _upiConfirmed = true;
  int _activeTab = 0; // 0 = Catalog, 1 = Current Bill

  @override
  void initState() {
    super.initState();
    _loadCatalog();
    _loadHolds();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _custNameCtrl.dispose();
    _custPhoneCtrl.dispose();
    _custEmailCtrl.dispose();
    _billDiscountCtrl.dispose();
    _cashRecCtrl.dispose();
    _utrCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadCatalog() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.get('/pos/catalog') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _products = ((res['products'] as List?) ?? const []).cast<Map<String, dynamic>>();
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

  Future<void> _loadHolds() async {
    try {
      final res = await ApiClient.get('/pos/holds') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _holds = ((res['holds'] as List?) ?? const []).cast<Map<String, dynamic>>();
      });
    } catch (_) {}
  }

  double get _subtotal => _cart.fold(0, (sum, item) => sum + item.lineTotal);
  double get _billDiscount => (double.tryParse(_billDiscountCtrl.text.trim()) ?? 0).clamp(0, _subtotal);
  double get _grandTotal => (_subtotal - _billDiscount).clamp(0, double.infinity);

  void _addVariantToCart(Map<String, dynamic> prod, Map<String, dynamic> variant) {
    final vId = (variant['id'] as num).toInt();
    final stock = (variant['stock'] as num?)?.toInt() ?? 0;
    if (stock <= 0 || variant['is_available'] == false) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Selected size/colour is out of stock')),
      );
      return;
    }
    final existingIdx = _cart.indexWhere((c) => c.variantId == vId);
    if (existingIdx >= 0) {
      if (_cart[existingIdx].quantity >= stock) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Max available stock reached ($stock)')),
        );
        return;
      }
      setState(() => _cart[existingIdx].quantity++);
    } else {
      final sellPrice = ((variant['selling_price'] ?? prod['selling_price'] ?? prod['price']) as num?)?.toDouble() ?? 0;
      final mrp = ((variant['mrp'] ?? prod['mrp'] ?? sellPrice) as num?)?.toDouble() ?? sellPrice;
      final imgs = (prod['images'] as List?) ?? const [];
      setState(() {
        _cart.add(_PosCartLine(
          productId: (prod['id'] as num?)?.toInt() ?? (variant['product_id'] as num).toInt(),
          variantId: vId,
          title: '${prod['title'] ?? variant['title'] ?? 'Item'}',
          size: variant['size']?.toString(),
          color: variant['color']?.toString(),
          sku: variant['sku']?.toString(),
          barcode: variant['barcode']?.toString(),
          imageUrl: imgs.isNotEmpty ? imgs.first.toString() : variant['primary_image']?.toString(),
          catalogPrice: sellPrice,
          mrp: mrp,
          customUnitPrice: sellPrice,
          maxStock: stock,
        ));
      });
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        duration: const Duration(milliseconds: 900),
        content: Text('Added ${prod['title'] ?? variant['title']} (${variant['size'] ?? 'Free'})'),
      ),
    );
  }

  Future<void> _lookupAndAddBarcode(String rawCode) async {
    final code = rawCode.trim();
    if (code.isEmpty) return;
    try {
      final res = await ApiClient.get('/pos/lookup/${Uri.encodeComponent(code)}') as Map<String, dynamic>;
      final v = Map<String, dynamic>.from(res['variant'] as Map);
      _addVariantToCart({'id': v['product_id'], 'title': v['title'], 'selling_price': v['selling_price'], 'mrp': v['mrp']}, v);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _openBarcodeScanner() async {
    final scanned = await showDialog<String>(
      context: context,
      builder: (c) => Dialog(
        backgroundColor: BrandTheme.bg,
        child: SizedBox(
          height: 360,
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
                    final code = cap.barcodes.firstOrNull?.rawValue;
                    if (code != null && code.trim().isNotEmpty) {
                      Navigator.pop(c, code.trim());
                    }
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (scanned != null && scanned.isNotEmpty) {
      await _lookupAndAddBarcode(scanned);
    }
  }

  void _pickProductVariant(Map<String, dynamic> prod) {
    final variants = ((prod['variants'] as List?) ?? const []).cast<Map<String, dynamic>>();
    if (variants.isEmpty) return;
    if (variants.length == 1) {
      _addVariantToCart(prod, variants.first);
      return;
    }
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: BrandTheme.bgElevated,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (c) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${prod['title']}',
                  style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              const Text('Select Colour & Size', style: TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
              const SizedBox(height: 12),
              Flexible(
                child: ListView(
                  shrinkWrap: true,
                  children: [
                    for (final v in variants)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          '${v['color'] ?? prod['primary_colour'] ?? 'Standard'} · Size ${v['size'] ?? 'Free'}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(
                          'Code: ${v['barcode'] ?? v['sku'] ?? '-'} · Stock: ${v['stock'] ?? 0}',
                          style: TextStyle(
                            color: ((v['stock'] as num?) ?? 0) > 0 ? BrandTheme.textSecondary : BrandTheme.crimson,
                            fontSize: 12,
                          ),
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              BrandTheme.formatInr((v['selling_price'] ?? prod['selling_price']) as num?),
                              style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(width: 8),
                            const Icon(Icons.add_circle, color: BrandTheme.gold),
                          ],
                        ),
                        onTap: () {
                          Navigator.pop(c);
                          _addVariantToCart(prod, v);
                        },
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _editCartUnitPrice(_PosCartLine item) async {
    final priceCtrl = TextEditingController(text: item.customUnitPrice.toStringAsFixed(0));
    final discCtrl = TextEditingController(text: item.lineDiscount.toStringAsFixed(0));
    final saved = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Adjust Price — ${item.title}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Catalogue Price: ${BrandTheme.formatInr(item.catalogPrice)} (can increase or decrease freely; customer bill prints final amount only)',
              style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: priceCtrl,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Custom Unit Price (INR)'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: discCtrl,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Extra Line Discount (INR, optional)'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Apply Price'),
          ),
        ],
      ),
    );
    if (saved == true) {
      final p = double.tryParse(priceCtrl.text.trim());
      final d = double.tryParse(discCtrl.text.trim()) ?? 0;
      if (p != null && p >= 0) {
        setState(() {
          item.customUnitPrice = p;
          item.lineDiscount = d.clamp(0, p * item.quantity);
        });
      }
    }
  }

  Future<void> _holdCurrentBill() async {
    if (_cart.isEmpty) return;
    try {
      await ApiClient.post('/pos/holds', {
        'customer_name': _custNameCtrl.text.trim().isEmpty ? 'Walk-in Customer' : _custNameCtrl.text.trim(),
        'total': _grandTotal,
        'items': _cart
            .map((e) => {
                  'product_id': e.productId,
                  'variant_id': e.variantId,
                  'title': e.title,
                  'size': e.size,
                  'color': e.color,
                  'sku': e.sku,
                  'barcode': e.barcode,
                  'image_url': e.imageUrl,
                  'quantity': e.quantity,
                  'catalog_price': e.catalogPrice,
                  'custom_unit_price': e.customUnitPrice,
                  'mrp': e.mrp,
                  'line_discount': e.lineDiscount,
                  'max_stock': e.maxStock,
                })
            .toList(),
      });
      setState(() => _cart.clear());
      await _loadHolds();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Bill placed on hold')));
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _resumeHold(Map<String, dynamic> hold) async {
    final payload = ((hold['cart_payload'] as List?) ?? const []).cast<Map<String, dynamic>>();
    setState(() {
      _cart.clear();
      _custNameCtrl.text = '${hold['customer_name'] ?? 'Walk-in Customer'}';
      for (final raw in payload) {
        _cart.add(_PosCartLine(
          productId: (raw['product_id'] as num?)?.toInt() ?? 0,
          variantId: (raw['variant_id'] as num?)?.toInt() ?? 0,
          title: '${raw['title'] ?? 'Item'}',
          size: raw['size']?.toString(),
          color: raw['color']?.toString(),
          sku: raw['sku']?.toString(),
          barcode: raw['barcode']?.toString(),
          imageUrl: raw['image_url']?.toString(),
          catalogPrice: (raw['catalog_price'] as num?)?.toDouble() ?? (raw['custom_unit_price'] as num?)?.toDouble() ?? 0,
          mrp: (raw['mrp'] as num?)?.toDouble() ?? 0,
          customUnitPrice: (raw['custom_unit_price'] as num?)?.toDouble() ?? 0,
          quantity: (raw['quantity'] as num?)?.toInt() ?? 1,
          lineDiscount: (raw['line_discount'] as num?)?.toDouble() ?? 0,
          maxStock: (raw['max_stock'] as num?)?.toInt() ?? 99,
        ));
      }
      _activeTab = 1;
    });
    try {
      await ApiClient.delete('/pos/holds/${hold['id']}');
      await _loadHolds();
    } catch (_) {}
  }

  Future<void> _completeSale() async {
    if (_cart.isEmpty || _checkingOut) return;
    if (_paymentMethod == 'upi' && !_upiConfirmed && _utrCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Confirm UPI payment or enter UTR reference before completing')),
      );
      return;
    }
    setState(() => _checkingOut = true);
    try {
      final res = await ApiClient.post('/pos/checkout', {
        'customer_name': _custNameCtrl.text.trim().isEmpty ? 'Walk-in Customer' : _custNameCtrl.text.trim(),
        'customer_phone': _custPhoneCtrl.text.trim(),
        'customer_email': _custEmailCtrl.text.trim(),
        'payment_method': _paymentMethod,
        'upi_confirmed': _paymentMethod == 'upi' ? _upiConfirmed : false,
        'payment_reference': _utrCtrl.text.trim(),
        'cash_received': _cashRecCtrl.text.trim().isEmpty ? null : double.tryParse(_cashRecCtrl.text.trim()),
        'discount_amount': _billDiscount,
        'notes': _notesCtrl.text.trim(),
        'idempotency_key': 'mobpos_${DateTime.now().millisecondsSinceEpoch}_${_cart.length}',
        'items': _cart
            .map((e) => {
                  'product_id': e.productId,
                  'variant_id': e.variantId,
                  'title': e.title,
                  'quantity': e.quantity,
                  'custom_unit_price': e.customUnitPrice,
                  'unit_price': e.customUnitPrice,
                  'price': e.customUnitPrice,
                  'discount_amount': e.lineDiscount,
                })
            .toList(),
      }) as Map<String, dynamic>;

      setState(() {
        _cart.clear();
        _billDiscountCtrl.text = '0';
        _cashRecCtrl.clear();
        _utrCtrl.clear();
        _notesCtrl.clear();
      });
      await _loadCatalog();
      ApiClient.refreshTick.value++;
      if (!mounted) return;
      await _showReceiptDialog(res);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _checkingOut = false);
    }
  }

  Future<void> _showReceiptDialog(Map<String, dynamic> checkoutRes) async {
    final order = (checkoutRes['order'] as Map?)?.cast<String, dynamic>() ?? {};
    final sale = (checkoutRes['sale'] as Map?)?.cast<String, dynamic>() ?? {};
    final dbOrderId = (order['id'] as num?)?.toInt();
    final billNo = '${sale['bill_no'] ?? order['order_id'] ?? ''}';
    final invNo = '${order['invoice_number'] ?? sale['invoice_number'] ?? billNo}';
    final total = (order['total'] ?? sale['total'] ?? 0) as num;

    await showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        icon: const Icon(Icons.check_circle, color: BrandTheme.emerald, size: 52),
        title: const Text('Bill Completed', style: TextStyle(fontWeight: FontWeight.w700)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Bill #: $billNo', style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600)),
            Text('Invoice #: $invNo', style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
            const SizedBox(height: 8),
            Text(BrandTheme.formatInr(total),
                style: const TextStyle(color: BrandTheme.gold, fontSize: 22, fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            const Text('GST: ₹0 (Non-GST Counter Billing)',
                style: TextStyle(color: BrandTheme.textMuted, fontSize: 11.5)),
            const SizedBox(height: 16),
            if (dbOrderId != null) ...[
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg, minimumSize: const Size.fromHeight(42)),
                onPressed: () async {
                  try {
                    final bytes = await ApiClient.downloadPdfBytes('/invoices/$dbOrderId/pdf');
                    final dir = await getTemporaryDirectory();
                    final f = File('${dir.path}/POS-$invNo.pdf');
                    await f.writeAsBytes(bytes, flush: true);
                    await Share.shareXFiles([XFile(f.path, mimeType: 'application/pdf')], text: 'Invoice $invNo');
                  } catch (e) {
                    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                  }
                },
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Download / Share PDF'),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        try {
                          await ApiClient.post('/pos/invoices/$dbOrderId/whatsapp', {});
                          if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('WhatsApp invoice sent!')));
                        } catch (e) {
                          if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                        }
                      },
                      icon: const Icon(Icons.chat, size: 16, color: BrandTheme.emerald),
                      label: const Text('WhatsApp'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        try {
                          await ApiClient.post('/pos/invoices/$dbOrderId/email', {});
                          if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Email invoice sent!')));
                        } catch (e) {
                          if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                        }
                      },
                      icon: const Icon(Icons.email_outlined, size: 16, color: BrandTheme.gold),
                      label: const Text('Email'),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('New Bill')),
        ],
      ),
    );
  }

  void _openReturnsDialog() {
    final billCtrl = TextEditingController();
    Map<String, dynamic>? foundOrder;
    String? err;
    bool searching = false;
    bool submitting = false;

    showDialog<void>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, setDlg) => AlertDialog(
          title: const Text('POS Return / Exchange'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: billCtrl,
                        decoration: const InputDecoration(labelText: 'Bill # or Order ID'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                      onPressed: searching
                          ? null
                          : () async {
                              setDlg(() {
                                searching = true;
                                err = null;
                              });
                              try {
                                final r = await ApiClient.get('/pos/returns/lookup?bill_no=${Uri.encodeQueryComponent(billCtrl.text.trim())}')
                                    as Map<String, dynamic>;
                                setDlg(() {
                                  foundOrder = Map<String, dynamic>.from((r['order'] ?? r) as Map);
                                  searching = false;
                                });
                              } catch (e) {
                                setDlg(() {
                                  err = '$e';
                                  searching = false;
                                });
                              }
                            },
                      child: const Text('Find'),
                    ),
                  ],
                ),
                if (err != null) ...[const SizedBox(height: 8), Text(err!, style: const TextStyle(color: BrandTheme.crimson))],
                if (foundOrder != null) ...[
                  const SizedBox(height: 10),
                  Text('Order: ${foundOrder!['order_id'] ?? billCtrl.text}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  Text('Customer: ${foundOrder!['full_name'] ?? '-'} · ${BrandTheme.formatInr(foundOrder!['total'] as num?)}',
                      style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: const Text('Close')),
            if (foundOrder != null)
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: BrandTheme.crimson, foregroundColor: Colors.white),
                onPressed: submitting
                    ? null
                    : () async {
                        setDlg(() => submitting = true);
                        try {
                          await ApiClient.post('/pos/returns', {
                            'order_id': foundOrder!['id'],
                            'bill_no': billCtrl.text.trim(),
                            'return_type': 'refund',
                            'refund_method': 'cash',
                            'reason': 'Mobile POS return',
                            'items': ((foundOrder!['items'] as List?) ?? const [])
                                .map((it) => {
                                      'product_id': it['product_id'],
                                      'variant_id': it['variant_id'],
                                      'quantity': it['quantity'] ?? 1,
                                      'refund_amount': (it['price'] ?? 0) * (it['quantity'] ?? 1),
                                    })
                                .toList(),
                          });
                          if (c.mounted) Navigator.pop(c);
                          if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Return processed')));
                        } catch (e) {
                          setDlg(() {
                            err = '$e';
                            submitting = false;
                          });
                        }
                      },
                child: Text(submitting ? 'Processing...' : 'Full Return'),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['pos.sales_billing', 'erp.manage_pos', 'erp.manage_orders'])) {
      return const AccessDeniedView(feature: 'Mobile Billing POS');
    }

    final q = _searchCtrl.text.trim().toLowerCase();
    final filtered = q.isEmpty
        ? _products
        : _products
            .where((p) =>
                '${p['title']}'.toLowerCase().contains(q) ||
                '${p['sku']}'.toLowerCase().contains(q) ||
                '${p['product_code']}'.toLowerCase().contains(q))
            .toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Billing POS'),
        actions: [
          IconButton(icon: const Icon(Icons.qr_code_scanner, color: BrandTheme.gold), tooltip: 'Scan Barcode', onPressed: _openBarcodeScanner),
          IconButton(icon: const Icon(Icons.assignment_return_outlined, color: BrandTheme.gold), tooltip: 'Returns', onPressed: _openReturnsDialog),
          if (_holds.isNotEmpty)
            PopupMenuButton<Map<String, dynamic>>(
              icon: Badge(label: Text('${_holds.length}'), child: const Icon(Icons.pause_circle_outline, color: BrandTheme.gold)),
              tooltip: 'Resume Held Bill',
              onSelected: _resumeHold,
              itemBuilder: (_) => _holds
                  .map((h) => PopupMenuItem(
                        value: h,
                        child: Text('${h['hold_code']} · ${h['customer_name']} (${BrandTheme.formatInr(h['total'] as num?)})'),
                      ))
                  .toList(),
            ),
        ],
      ),
      body: Column(
        children: [
          const OfflineBanner(),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 4, 14, 8),
            child: Row(
              children: [
                Expanded(
                  child: ChoiceChip(
                    label: const Center(child: Text('Catalogue & Scan')),
                    selected: _activeTab == 0,
                    selectedColor: BrandTheme.gold,
                    labelStyle: TextStyle(color: _activeTab == 0 ? BrandTheme.bg : BrandTheme.textPrimary, fontWeight: FontWeight.w700),
                    onSelected: (_) => setState(() => _activeTab = 0),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: ChoiceChip(
                    label: Center(child: Text('Bill (${_cart.fold<int>(0, (s, i) => s + i.quantity)}) · ${BrandTheme.formatInr(_grandTotal)}')),
                    selected: _activeTab == 1,
                    selectedColor: BrandTheme.gold,
                    labelStyle: TextStyle(color: _activeTab == 1 ? BrandTheme.bg : BrandTheme.textPrimary, fontWeight: FontWeight.w700),
                    onSelected: (_) => setState(() => _activeTab = 1),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _activeTab == 0 ? _buildCatalogView(filtered) : _buildBillView(),
          ),
        ],
      ),
    );
  }

  Widget _buildCatalogView(List<Map<String, dynamic>> filtered) {
    if (_loading) return const LoadingStateView(message: 'Loading POS catalogue...');
    if (_error != null) return ErrorStateView(error: _error!, onRetry: _loadCatalog);
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  decoration: const InputDecoration(
                    hintText: 'Search product or press Enter on barcode/SKU...',
                    prefixIcon: Icon(Icons.search, color: BrandTheme.goldMuted),
                  ),
                  onChanged: (_) => setState(() {}),
                  onSubmitted: _lookupAndAddBarcode,
                ),
              ),
              const SizedBox(width: 8),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg, minimumSize: const Size(0, 50)),
                onPressed: _openBarcodeScanner,
                icon: const Icon(Icons.qr_code_scanner, size: 18),
                label: const Text('Scan'),
              ),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            color: BrandTheme.gold,
            onRefresh: _loadCatalog,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(14, 2, 14, 24),
              itemCount: filtered.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, idx) {
                final p = filtered[idx];
                final sell = (p['selling_price'] ?? p['price']) as num? ?? 0;
                final mrp = (p['mrp'] as num?) ?? sell;
                final imgs = (p['images'] as List?) ?? const [];
                final stock = (p['total_stock'] as num?)?.toInt() ?? 0;
                return InkWell(
                  onTap: () => _pickProductVariant(p),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.all(11),
                    decoration: BoxDecoration(
                      color: BrandTheme.card,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: BrandTheme.border),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 52,
                          height: 52,
                          decoration: BoxDecoration(
                            color: BrandTheme.cardSoft,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: imgs.isNotEmpty
                              ? Image.network('${imgs.first}', fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.checkroom, color: BrandTheme.goldMuted))
                              : const Icon(Icons.checkroom, color: BrandTheme.goldMuted),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${p['title']}', maxLines: 1, overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
                              Text('${p['category'] ?? 'Apparel'} · Code ${p['product_code'] ?? '-'} · Stock $stock',
                                  style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5)),
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  Text(BrandTheme.formatInr(sell),
                                      style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w800, fontSize: 14)),
                                  if (mrp > sell) ...[
                                    const SizedBox(width: 6),
                                    Text(BrandTheme.formatInr(mrp),
                                        style: const TextStyle(
                                            color: BrandTheme.textMuted, fontSize: 11.5, decoration: TextDecoration.lineThrough)),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.add_circle, color: BrandTheme.gold, size: 26),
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

  Widget _buildBillView() {
    if (_cart.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.point_of_sale_outlined, color: BrandTheme.goldMuted, size: 52),
            const SizedBox(height: 10),
            const Text('Bill cart is empty', style: TextStyle(color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            const Text('Scan a barcode or pick garments from Catalogue', style: TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
            const SizedBox(height: 14),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
              onPressed: () => setState(() => _activeTab = 0),
              child: const Text('Browse Catalogue'),
            ),
          ],
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 28),
      children: [
        for (int i = 0; i < _cart.length; i++)
          Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: BrandTheme.border),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_cart[i].title, style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 13.5)),
                      Text('${_cart[i].color ?? 'Default'} · Size ${_cart[i].size ?? 'Free'}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5)),
                      const SizedBox(height: 5),
                      InkWell(
                        onTap: () => _editCartUnitPrice(_cart[i]),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Unit: ${BrandTheme.formatInr(_cart[i].customUnitPrice)}',
                              style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 13),
                            ),
                            const SizedBox(width: 5),
                            const Icon(Icons.edit_outlined, size: 14, color: BrandTheme.goldMuted),
                            if (_cart[i].lineDiscount > 0) ...[
                              const SizedBox(width: 6),
                              Text('-${BrandTheme.formatInr(_cart[i].lineDiscount)}',
                                  style: const TextStyle(color: BrandTheme.emerald, fontSize: 11.5)),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                Row(
                  children: [
                    IconButton(
                      icon: const Icon(Icons.remove_circle_outline, size: 20),
                      onPressed: () => setState(() {
                        if (_cart[i].quantity > 1) {
                          _cart[i].quantity--;
                        } else {
                          _cart.removeAt(i);
                        }
                      }),
                    ),
                    Text('${_cart[i].quantity}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                    IconButton(
                      icon: const Icon(Icons.add_circle_outline, size: 20, color: BrandTheme.gold),
                      onPressed: () {
                        if (_cart[i].quantity < _cart[i].maxStock) {
                          setState(() => _cart[i].quantity++);
                        }
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: BrandTheme.card,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: BrandTheme.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('CUSTOMER DETAILS',
                  style: TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
              const SizedBox(height: 8),
              TextField(controller: _custNameCtrl, decoration: const InputDecoration(labelText: 'Customer Name')),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _custPhoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(labelText: 'WhatsApp / Mobile'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _custEmailCtrl,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(labelText: 'Email (optional)'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              const Text('PAYMENT & TOTALS',
                  style: TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: [
                  for (final m in [('cash', 'Cash'), ('upi', 'UPI'), ('card', 'Card')])
                    ChoiceChip(
                      label: Text(m.$2),
                      selected: _paymentMethod == m.$1,
                      selectedColor: BrandTheme.gold,
                      labelStyle: TextStyle(color: _paymentMethod == m.$1 ? BrandTheme.bg : BrandTheme.textPrimary, fontWeight: FontWeight.w700),
                      onSelected: (_) => setState(() => _paymentMethod = m.$1),
                    ),
                ],
              ),
              if (_paymentMethod == 'upi') ...[
                const SizedBox(height: 6),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _upiConfirmed,
                  activeColor: BrandTheme.gold,
                  title: const Text('UPI Payment Received & Confirmed', style: TextStyle(fontSize: 13)),
                  onChanged: (v) => setState(() => _upiConfirmed = v ?? true),
                ),
                TextField(controller: _utrCtrl, decoration: const InputDecoration(labelText: 'UTR Reference (optional)')),
              ],
              if (_paymentMethod == 'cash') ...[
                const SizedBox(height: 8),
                TextField(
                  controller: _cashRecCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'Cash Received (optional)'),
                ),
              ],
              const SizedBox(height: 8),
              TextField(
                controller: _billDiscountCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Extra Bill Discount (INR)'),
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Subtotal', style: TextStyle(color: BrandTheme.textSecondary)),
                  Text(BrandTheme.formatInr(_subtotal), style: const TextStyle(fontWeight: FontWeight.w600)),
                ],
              ),
              const SizedBox(height: 4),
              const Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('GST (Non-GST Counter)', style: TextStyle(color: BrandTheme.textSecondary)),
                  Text('₹0', style: TextStyle(color: BrandTheme.textSecondary, fontWeight: FontWeight.w600)),
                ],
              ),
              const Divider(color: BrandTheme.border, height: 18),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Payable Total', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  Text(BrandTheme.formatInr(_grandTotal),
                      style: const TextStyle(color: BrandTheme.gold, fontSize: 20, fontWeight: FontWeight.w800)),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  OutlinedButton.icon(
                    onPressed: _checkingOut ? null : _holdCurrentBill,
                    icon: const Icon(Icons.pause, size: 17, color: BrandTheme.gold),
                    label: const Text('Hold'),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: BrandTheme.gold,
                        foregroundColor: BrandTheme.bg,
                        minimumSize: const Size.fromHeight(48),
                      ),
                      onPressed: _checkingOut ? null : _completeSale,
                      icon: const Icon(Icons.check_circle_outline),
                      label: Text(_checkingOut ? 'Completing...' : 'Complete Sale & Generate Bill',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
