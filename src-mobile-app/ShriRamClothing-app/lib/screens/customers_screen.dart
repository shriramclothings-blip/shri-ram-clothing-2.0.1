import 'dart:async';
import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class CustomersScreen extends StatefulWidget {
  const CustomersScreen({super.key});

  @override
  State<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends State<CustomersScreen> {
  final _searchCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  Timer? _debounce;

  int _page = 1;
  bool _hasMore = true;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  final List<Map<String, dynamic>> _customers = [];

  @override
  void initState() {
    super.initState();
    _load(reset: true);
    _scrollCtrl.addListener(_onScroll);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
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
    if (user == null ||
        !user.hasAny(['erp.manage_users', 'erp.manage_orders', 'erp.manage_finance', 'erp.manage_pos'])) {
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
      final res = await ApiClient.get('/customers?page=$_page&limit=20&search=$q')
          as Map<String, dynamic>;
      final list = ((res['customers'] as List?) ?? const []).cast<Map<String, dynamic>>();
      final totalPages = ((res['pagination'] as Map?)?['totalPages'] as num?)?.toInt() ?? 1;
      if (!mounted) return;
      setState(() {
        if (reset) _customers.clear();
        _customers.addAll(list);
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
    if (user == null ||
        !user.hasAny(['erp.manage_users', 'erp.manage_orders', 'erp.manage_finance', 'erp.manage_pos'])) {
      return Scaffold(
          appBar: AppBar(title: const Text('Customers')),
          body: const AccessDeniedView(feature: 'Customers'));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Customer Directory')),
      body: Column(
        children: [
          const OfflineBanner(),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search by customer name, phone or email...',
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
          Expanded(child: _buildList()),
        ],
      ),
    );
  }

  Widget _buildList() {
    if (_loading && _customers.isEmpty) {
      return const LoadingStateView(message: 'Loading customers...');
    }
    if (_error != null && _customers.isEmpty) {
      return ErrorStateView(error: _error!, onRetry: () => _load(reset: true));
    }
    if (_customers.isEmpty) {
      return const EmptyStateView(
        icon: Icons.people_outline,
        title: 'No Customers Found',
        subtitle: 'Registered customers will appear here.',
      );
    }

    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: () => _load(reset: true),
      child: ListView.separated(
        controller: _scrollCtrl,
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
        itemCount: _customers.length + (_loadingMore ? 1 : 0),
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          if (idx >= _customers.length) {
            return const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator(color: BrandTheme.gold)),
            );
          }
          final c = _customers[idx];
          return Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: BrandTheme.border),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  backgroundColor: BrandTheme.cardSoft,
                  child: Text(
                    '${c['name'] ?? 'C'}'.trim().isNotEmpty ? '${c['name']}'.trim()[0].toUpperCase() : 'C',
                    style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${c['name'] ?? 'Customer'}',
                          style: const TextStyle(
                              color: BrandTheme.textPrimary, fontSize: 14.5, fontWeight: FontWeight.w600)),
                      Text('${c['phone'] ?? ''} · ${c['email'] ?? ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('${c['orders'] ?? 0} order(s)',
                        style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 12.5)),
                    if (c['totalSpend'] != null)
                      Text(BrandTheme.formatInr(c['totalSpend'] as num?),
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
