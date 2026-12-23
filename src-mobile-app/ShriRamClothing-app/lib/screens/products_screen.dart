import 'dart:async';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class ProductsScreen extends StatefulWidget {
  const ProductsScreen({super.key});

  @override
  State<ProductsScreen> createState() => _ProductsScreenState();
}

class _ProductsScreenState extends State<ProductsScreen> {
  final _searchCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  Timer? _debounce;

  String _stockFilter = 'all';
  int _page = 1;
  bool _hasMore = true;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  final List<Map<String, dynamic>> _products = [];

  @override
  void initState() {
    super.initState();
    _load(reset: true);
    ApiClient.refreshTick.addListener(_onRefresh);
    _scrollCtrl.addListener(_onScroll);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    _scrollCtrl.dispose();
    ApiClient.refreshTick.removeListener(_onRefresh);
    super.dispose();
  }

  void _onRefresh() {
    if (mounted) _load(reset: true);
  }

  void _onScroll() {
    if (_scrollCtrl.position.pixels >= _scrollCtrl.position.maxScrollExtent - 220 &&
        !_loading &&
        !_loadingMore &&
        _hasMore) {
      _load(reset: false);
    }
  }

  Future<void> _load({required bool reset}) async {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['erp.manage_inventory', 'erp.manage_pos', 'erp.manage_orders'])) {
      setState(() => _loading = false);
      return;
    }
    if (reset) {
      setState(() {
        _page = 1;
        _hasMore = true;
        _loading = true;
        _error = null;
      });
    } else {
      setState(() => _loadingMore = true);
    }

    try {
      final q = Uri.encodeQueryComponent(_searchCtrl.text.trim());
      final res = await ApiClient.get('/products?page=$_page&limit=20&filter=$_stockFilter&search=$q')
          as Map<String, dynamic>;
      final list = ((res['products'] as List?) ?? const []).cast<Map<String, dynamic>>();
      final totalPages = ((res['pagination'] as Map?)?['totalPages'] as num?)?.toInt() ?? 1;
      if (!mounted) return;
      setState(() {
        if (reset) _products.clear();
        _products.addAll(list);
        _hasMore = _page < totalPages;
        if (_hasMore) _page++;
        _loading = false;
        _loadingMore = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
        _loadingMore = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['erp.manage_inventory', 'erp.manage_pos', 'erp.manage_orders'])) {
      return const AccessDeniedView(feature: 'Products');
    }
    final canEdit = user.hasAny(['erp.manage_inventory']);

    return Scaffold(
      appBar: AppBar(title: const Text('Products')),
      floatingActionButton: canEdit
          ? FloatingActionButton.extended(
              backgroundColor: BrandTheme.gold,
              foregroundColor: BrandTheme.bg,
              onPressed: () => _openEditor(null),
              icon: const Icon(Icons.add),
              label: const Text('Add Product', style: TextStyle(fontWeight: FontWeight.w700)),
            )
          : null,
      body: Column(
        children: [
          const OfflineBanner(),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search product name, 6-char ID, SKU or barcode...',
                prefixIcon: const Icon(Icons.search, color: BrandTheme.goldMuted),
                suffixIcon: _searchCtrl.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.close, size: 18),
                        onPressed: () {
                          _searchCtrl.clear();
                          _load(reset: true);
                        },
                      )
                    : null,
              ),
              onChanged: (_) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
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
                  ('all', 'All Products'),
                  ('low_stock', 'Low Stock (1–5)'),
                  ('out_of_stock', 'Out of Stock'),
                ]) ...[
                  ChoiceChip(
                    label: Text(f.$2),
                    selected: _stockFilter == f.$1,
                    selectedColor: BrandTheme.gold,
                    labelStyle: TextStyle(
                      color: _stockFilter == f.$1 ? BrandTheme.bg : BrandTheme.textPrimary,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                    onSelected: (_) {
                      _stockFilter = f.$1;
                      _load(reset: true);
                    },
                  ),
                  const SizedBox(width: 6),
                ],
              ],
            ),
          ),
          const SizedBox(height: 8),
          Expanded(child: _buildList(canEdit)),
        ],
      ),
    );
  }

  Widget _buildList(bool canEdit) {
    if (_loading && _products.isEmpty) {
      return const LoadingStateView(message: 'Loading product catalogue...');
    }
    if (_error != null && _products.isEmpty) {
      return ErrorStateView(error: _error!, onRetry: () => _load(reset: true));
    }
    if (_products.isEmpty) {
      return const EmptyStateView(
        icon: Icons.checkroom,
        title: 'No Products Found',
        subtitle: 'No products match the selected filter.',
      );
    }

    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: () => _load(reset: true),
      child: ListView.separated(
        controller: _scrollCtrl,
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 88),
        itemCount: _products.length + (_loadingMore ? 1 : 0),
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          if (idx >= _products.length) {
            return const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator(color: BrandTheme.gold)),
            );
          }
          final p = _products[idx];
          final stock = (p['stock'] as num?)?.toInt() ?? 0;
          final sellPrice = (p['sellingPrice'] ?? p['price']) as num? ?? 0;
          final mrp = (p['mrp'] as num?) ?? sellPrice;
          final discPct = (p['discountPercent'] as num?)?.toDouble() ?? 0;
          final hasDiscount = mrp > sellPrice && sellPrice > 0;
          final variants = (p['variants'] as List?) ?? const [];
          final stockColor = stock <= 0
              ? BrandTheme.crimson
              : stock <= 5
                  ? BrandTheme.amber
                  : BrandTheme.emerald;

          return InkWell(
            onTap: () => _openProductDetails(p, canEdit),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: BrandTheme.border),
              ),
              child: Row(
                children: [
                  Container(
                    width: 58,
                    height: 58,
                    decoration: BoxDecoration(
                      color: BrandTheme.cardSoft,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: BrandTheme.border),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: (p['imageUrl'] != null && '${p['imageUrl']}'.isNotEmpty)
                        ? Image.network(
                            '${p['imageUrl']}',
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) =>
                                const Icon(Icons.checkroom, color: BrandTheme.goldMuted),
                          )
                        : const Icon(Icons.checkroom, color: BrandTheme.goldMuted),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${p['title'] ?? p['name'] ?? 'Product'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: BrandTheme.textPrimary,
                            fontSize: 14.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${p['category'] ?? 'Apparel'} · Code: ${p['productCode'] ?? p['code'] ?? '-'}'
                          '${variants.isNotEmpty ? ' · ${variants.length} vars' : ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                        ),
                        const SizedBox(height: 5),
                        Wrap(
                          spacing: 8,
                          runSpacing: 4,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              BrandTheme.formatInr(sellPrice),
                              style: const TextStyle(
                                color: BrandTheme.gold,
                                fontWeight: FontWeight.w800,
                                fontSize: 14.5,
                              ),
                            ),
                            if (hasDiscount)
                              Text(
                                BrandTheme.formatInr(mrp),
                                style: const TextStyle(
                                  color: BrandTheme.textMuted,
                                  fontSize: 11.5,
                                  decoration: TextDecoration.lineThrough,
                                ),
                              ),
                            if (hasDiscount && discPct > 0)
                              StatusPill(
                                label: '${discPct.toStringAsFixed(discPct % 1 == 0 ? 0 : 1)}% OFF',
                                color: BrandTheme.emerald,
                              ),
                            StatusPill(label: '$stock in stock', color: stockColor),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (canEdit)
                    IconButton(
                      icon: const Icon(Icons.edit_outlined, color: BrandTheme.goldMuted, size: 19),
                      onPressed: () => _openEditor(p),
                    )
                  else
                    const Icon(Icons.chevron_right, color: BrandTheme.textMuted, size: 20),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _openProductDetails(Map<String, dynamic> p, bool canEdit) {
    final sellPrice = (p['sellingPrice'] ?? p['price']) as num? ?? 0;
    final mrp = (p['mrp'] as num?) ?? sellPrice;
    final discPct = (p['discountPercent'] as num?)?.toDouble() ?? 0;
    final variants = ((p['variants'] as List?) ?? const []).cast<Map<String, dynamic>>();

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: BrandTheme.bgElevated,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (c) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.72,
        maxChildSize: 0.94,
        builder: (_, sc) => ListView(
          controller: sc,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(color: BrandTheme.borderStrong, borderRadius: BorderRadius.circular(2)),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                if (p['imageUrl'] != null && '${p['imageUrl']}'.isNotEmpty)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.network('${p['imageUrl']}', width: 68, height: 68, fit: BoxFit.cover),
                  ),
                if (p['imageUrl'] != null && '${p['imageUrl']}'.isNotEmpty) const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${p['title'] ?? p['name']}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 16)),
                      const SizedBox(height: 3),
                      Text(
                        '${p['category'] ?? 'Apparel'} · Code: ${p['productCode'] ?? p['code'] ?? '-'}',
                        style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5),
                      ),
                      const SizedBox(height: 5),
                      Wrap(
                        spacing: 8,
                        children: [
                          Text(BrandTheme.formatInr(sellPrice),
                              style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w800, fontSize: 16)),
                          if (mrp > sellPrice)
                            Text(BrandTheme.formatInr(mrp),
                                style: const TextStyle(
                                  color: BrandTheme.textMuted,
                                  fontSize: 13,
                                  decoration: TextDecoration.lineThrough,
                                )),
                          if (mrp > sellPrice && discPct > 0)
                            StatusPill(
                              label: '${discPct.toStringAsFixed(discPct % 1 == 0 ? 0 : 1)}% OFF',
                              color: BrandTheme.emerald,
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (p['fabric'] != null || p['fitType'] != null || p['primaryColour'] != null)
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  if (p['primaryColour'] != null) StatusPill(label: 'Colour: ${p['primaryColour']}', color: BrandTheme.gold),
                  if (p['fabric'] != null) StatusPill(label: 'Fabric: ${p['fabric']}', color: BrandTheme.textSecondary),
                  if (p['fitType'] != null) StatusPill(label: 'Fit: ${p['fitType']}', color: BrandTheme.textSecondary),
                ],
              ),
            const SizedBox(height: 16),
            Text('SIZE & COLOUR VARIANTS (${variants.length})',
                style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
            const SizedBox(height: 8),
            if (variants.isEmpty)
              const Text('No size variants configured yet.', style: TextStyle(color: BrandTheme.textSecondary, fontSize: 13))
            else
              for (final v in variants)
                Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: BrandTheme.card,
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
                              '${v['color'] ?? p['primaryColour'] ?? 'Default'} · Size ${v['size'] ?? 'Free'}',
                              style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 13.5),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'SKU: ${v['sku'] ?? '-'} · Barcode: ${v['barcode'] ?? p['productCode'] ?? '-'}',
                              style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            BrandTheme.formatInr((v['sellingPrice'] ?? sellPrice) as num?),
                            style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 13.5),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Stock: ${v['stock'] ?? 0}',
                            style: TextStyle(
                              color: ((v['stock'] as num?) ?? 0) > 0 ? BrandTheme.emerald : BrandTheme.crimson,
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
            if (canEdit) ...[
              const SizedBox(height: 12),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                onPressed: () {
                  Navigator.pop(c);
                  _openEditor(p);
                },
                icon: const Icon(Icons.edit_outlined),
                label: const Text('Edit Base Details & Photo', style: TextStyle(fontWeight: FontWeight.w700)),
              ),
            ],
          ],
        ),
      ),
    );
  }

  void _openEditor(Map<String, dynamic>? existing) {
    final isEdit = existing != null;
    final nameCtrl = TextEditingController(text: '${existing?['title'] ?? existing?['name'] ?? ''}');
    final priceCtrl = TextEditingController(text: existing != null ? '${existing['basePrice'] ?? existing['price']}' : '');
    final stockCtrl = TextEditingController(text: existing != null ? '${existing['stock'] ?? 0}' : '10');
    final codeCtrl = TextEditingController(text: '${existing?['code'] ?? ''}');
    final descCtrl = TextEditingController(text: '${existing?['description'] ?? ''}');
    bool saving = false;
    bool uploading = false;

    showDialog<void>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, setDlgState) => AlertDialog(
          title: Text(isEdit ? 'Edit Product' : 'Add New Product'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Product Name'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: priceCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'Price (INR)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: stockCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Stock Quantity'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: codeCtrl,
                  decoration: const InputDecoration(labelText: 'Barcode / Tag Code (optional)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Description (optional)'),
                ),
                if (isEdit) ...[
                  const SizedBox(height: 14),
                  OutlinedButton.icon(
                    onPressed: uploading
                        ? null
                        : () async {
                            final img = await ImagePicker()
                                .pickImage(source: ImageSource.gallery, maxWidth: 1600, imageQuality: 85);
                            if (img == null) return;
                            setDlgState(() => uploading = true);
                            try {
                              await ApiClient.uploadProductImage((existing['id'] as num).toInt(), img.path);
                              _load(reset: true);
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Photo uploaded to website catalog!')),
                                );
                              }
                            } catch (e) {
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                              }
                            } finally {
                              if (c.mounted) setDlgState(() => uploading = false);
                            }
                          },
                    icon: uploading
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.photo_camera_outlined, color: BrandTheme.gold),
                    label: Text(uploading ? 'Uploading photo...' : 'Upload Product Photo'),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
              onPressed: saving
                  ? null
                  : () async {
                      final name = nameCtrl.text.trim();
                      final price = num.tryParse(priceCtrl.text.trim());
                      final stock = int.tryParse(stockCtrl.text.trim());
                      if (name.length < 2 || price == null || price <= 0 || stock == null || stock < 0) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Enter a valid name, positive price, and stock')),
                        );
                        return;
                      }
                      setDlgState(() => saving = true);
                      try {
                        final body = {
                          'title': name,
                          'price': price,
                          'stock': stock,
                          'code': codeCtrl.text.trim(),
                          'description': descCtrl.text.trim(),
                        };
                        if (isEdit) {
                          await ApiClient.put('/products/${existing['id']}', body);
                        } else {
                          await ApiClient.post('/products', body);
                        }
                        if (c.mounted) Navigator.pop(c);
                        _load(reset: true);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text(isEdit ? 'Product updated' : 'Product added to website')),
                          );
                        }
                      } catch (e) {
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                        }
                      } finally {
                        if (c.mounted) setDlgState(() => saving = false);
                      }
                    },
              child: Text(saving ? 'Saving...' : 'Save Product'),
            ),
          ],
        ),
      ),
    );
  }
}
