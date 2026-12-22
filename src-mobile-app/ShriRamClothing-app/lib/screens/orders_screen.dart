import 'dart:async';
import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  final _searchCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  Timer? _debounce;

  String _statusFilter = 'all';
  String _channelFilter = 'ALL';
  int _page = 1;
  bool _hasMore = true;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  final List<Map<String, dynamic>> _orders = [];

  static const _statusOptions = ['all', 'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];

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
    if (user == null || !user.hasAny(['erp.manage_orders', 'erp.manage_pos'])) {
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
      final st = _statusFilter == 'all' ? '' : _statusFilter;
      final ch = _channelFilter == 'ALL' ? '' : _channelFilter;
      final res = await ApiClient.get('/orders?page=$_page&limit=20&status=$st&channel=$ch&search=$q')
          as Map<String, dynamic>;
      final list = ((res['orders'] as List?) ?? const []).cast<Map<String, dynamic>>();
      final pag = (res['pagination'] as Map?) ?? {};
      final totalPages = (pag['totalPages'] as num?)?.toInt() ?? 1;

      if (!mounted) return;
      setState(() {
        if (reset) _orders.clear();
        _orders.addAll(list);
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
    if (user == null || !user.hasAny(['erp.manage_orders', 'erp.manage_pos'])) {
      return const AccessDeniedView(feature: 'Orders');
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Orders')),
      body: Column(
        children: [
          const OfflineBanner(),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search order #, invoice #, customer or phone...',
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
                for (final ch in ['ALL', 'WEBSITE', 'POS']) ...[
                  ChoiceChip(
                    label: Text(ch == 'ALL' ? 'All Channels' : ch),
                    selected: _channelFilter == ch,
                    selectedColor: BrandTheme.gold,
                    labelStyle: TextStyle(
                      color: _channelFilter == ch ? BrandTheme.bg : BrandTheme.textPrimary,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                    onSelected: (_) {
                      _channelFilter = ch;
                      _load(reset: true);
                    },
                  ),
                  const SizedBox(width: 6),
                ],
                const VerticalDivider(color: BrandTheme.border, width: 14),
                for (final st in _statusOptions) ...[
                  ChoiceChip(
                    label: Text(st == 'all' ? 'All Status' : BrandTheme.statusLabel(st)),
                    selected: _statusFilter == st,
                    selectedColor: BrandTheme.cardSoft,
                    side: BorderSide(
                      color: _statusFilter == st ? BrandTheme.gold : BrandTheme.border,
                    ),
                    labelStyle: TextStyle(
                      color: _statusFilter == st ? BrandTheme.gold : BrandTheme.textSecondary,
                      fontSize: 12,
                    ),
                    onSelected: (_) {
                      _statusFilter = st;
                      _load(reset: true);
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

  Widget _buildList() {
    if (_loading && _orders.isEmpty) {
      return const LoadingStateView(message: 'Loading orders...');
    }
    if (_error != null && _orders.isEmpty) {
      return ErrorStateView(error: _error!, onRetry: () => _load(reset: true));
    }
    if (_orders.isEmpty) {
      return const EmptyStateView(
        icon: Icons.shopping_bag_outlined,
        title: 'No Matching Orders',
        subtitle: 'Try clearing your search or status filter.',
      );
    }

    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: () => _load(reset: true),
      child: ListView.separated(
        controller: _scrollCtrl,
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
        itemCount: _orders.length + (_loadingMore ? 1 : 0),
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          if (idx >= _orders.length) {
            return const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator(color: BrandTheme.gold)),
            );
          }
          final o = _orders[idx];
          return InkWell(
            onTap: () => _openOrderDetails(o),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(14),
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
                          '#${o['orderNumber'] ?? o['id']}',
                          style: const TextStyle(
                            color: BrandTheme.textPrimary,
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      StatusPill(
                        label: '${o['channel'] ?? 'WEBSITE'}',
                        color: BrandTheme.goldMuted,
                      ),
                      const SizedBox(width: 6),
                      StatusPill(
                        label: BrandTheme.statusLabel(o['status']?.toString()),
                        color: BrandTheme.statusColor(o['status']?.toString()),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${o['customer'] ?? 'Customer'} · ${o['phone'] ?? ''}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13),
                        ),
                      ),
                      Text(
                        BrandTheme.formatInr(o['total'] as num?),
                        style: const TextStyle(
                          color: BrandTheme.gold,
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Payment: ${BrandTheme.statusLabel(o['paymentStatus']?.toString())} · ${o['itemCount'] ?? 0} item(s)',
                    style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _openOrderDetails(Map<String, dynamic> o) {
    final canManageOrders = ApiClient.currentUser?.hasAny(['erp.manage_orders']) ?? false;
    final items = ((o['items'] as List?) ?? const []).cast<Map<String, dynamic>>();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (c) => SafeArea(
        child: DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.72,
          maxChildSize: 0.92,
          builder: (_, sc) => ListView(
            controller: sc,
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Order #${o['orderNumber'] ?? o['id']}',
                      style: const TextStyle(
                        color: BrandTheme.textPrimary,
                        fontSize: 19,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  StatusPill(
                    label: BrandTheme.statusLabel(o['status']?.toString()),
                    color: BrandTheme.statusColor(o['status']?.toString()),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              _infoRow('Customer', '${o['customer'] ?? '-'}'),
              _infoRow('Mobile', '${o['phone'] ?? '-'}'),
              _infoRow('Channel', '${o['channel'] ?? 'WEBSITE'}'),
              _infoRow('Invoice Number', '${o['invoiceNumber'] ?? 'Pending'}'),
              _infoRow('Payment', '${BrandTheme.statusLabel(o['paymentMethod']?.toString())} (${BrandTheme.statusLabel(o['paymentStatus']?.toString())})'),
              _infoRow('Order Total', BrandTheme.formatInr(o['total'] as num?)),
              if (o['trackingId'] != null) _infoRow('Tracking ID', '${o['trackingId']} (${o['courierName'] ?? ''})'),
              const Divider(color: BrandTheme.border, height: 24),
              const Text('Items',
                  style: TextStyle(color: BrandTheme.gold, fontSize: 14, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              for (final it in items)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${it['title'] ?? 'Item'} (${it['size'] ?? ''}${it['color'] != null ? ' · ${it['color']}' : ''}) × ${it['quantity'] ?? 1}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 13),
                        ),
                      ),
                      Text(
                        BrandTheme.formatInr((it['price'] as num?) ?? 0),
                        style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13),
                      ),
                    ],
                  ),
                ),
              if (canManageOrders) ...[
                const Divider(color: BrandTheme.border, height: 24),
                const Text('Update Order Status',
                    style: TextStyle(color: BrandTheme.gold, fontSize: 14, fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final st in ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'])
                      ActionChip(
                        label: Text(BrandTheme.statusLabel(st)),
                        backgroundColor: o['status'] == st ? BrandTheme.gold : BrandTheme.cardSoft,
                        labelStyle: TextStyle(
                          color: o['status'] == st ? BrandTheme.bg : BrandTheme.textPrimary,
                          fontWeight: FontWeight.w600,
                        ),
                        onPressed: () async {
                          try {
                            await ApiClient.patch('/orders/${o['id']}', {'status': st});
                            if (c.mounted) Navigator.pop(c);
                            _load(reset: true);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text('Order updated to ${BrandTheme.statusLabel(st)}')),
                              );
                            }
                          } catch (e) {
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                            }
                          }
                        },
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _infoRow(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            SizedBox(
              width: 120,
              child: Text(label, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
            ),
            Expanded(
              child: Text(value,
                  style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 13.5, fontWeight: FontWeight.w500)),
            ),
          ],
        ),
      );
}
