import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class InvoicesScreen extends StatefulWidget {
  const InvoicesScreen({super.key});

  @override
  State<InvoicesScreen> createState() => _InvoicesScreenState();
}

class _InvoicesScreenState extends State<InvoicesScreen> {
  final _searchCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  Timer? _debounce;

  String _sourceFilter = 'ALL';
  int _page = 1;
  bool _hasMore = true;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  final List<Map<String, dynamic>> _invoices = [];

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
    if (user == null || !user.hasAny(['erp.manage_finance', 'erp.manage_orders', 'erp.manage_pos'])) {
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
      final src = _sourceFilter == 'ALL' ? '' : _sourceFilter;
      final res = await ApiClient.get('/invoices?page=$_page&limit=20&source=$src&search=$q')
          as Map<String, dynamic>;
      final list = ((res['invoices'] as List?) ?? const []).cast<Map<String, dynamic>>();
      final totalPages = ((res['pagination'] as Map?)?['totalPages'] as num?)?.toInt() ?? 1;
      if (!mounted) return;
      setState(() {
        if (reset) _invoices.clear();
        _invoices.addAll(list);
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

  Future<void> _downloadAndShare(Map<String, dynamic> inv) async {
    try {
      final bytes = await ApiClient.downloadPdfBytes('/invoices/${inv['id']}/pdf');
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/${inv['id']}.pdf');
      await f.writeAsBytes(bytes);
      await Share.shareXFiles([XFile(f.path)], text: 'Shri Ram Clothings Invoice ${inv['id']}');
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['erp.manage_finance', 'erp.manage_orders', 'erp.manage_pos'])) {
      return Scaffold(appBar: AppBar(title: const Text('Invoices')), body: const AccessDeniedView(feature: 'Invoices'));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Invoices & Billing')),
      body: Column(
        children: [
          const OfflineBanner(),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search invoice #, order #, customer or phone...',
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
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Row(
              children: [
                for (final s in ['ALL', 'WEBSITE', 'POS']) ...[
                  ChoiceChip(
                    label: Text(s == 'ALL' ? 'All Sources' : s),
                    selected: _sourceFilter == s,
                    selectedColor: BrandTheme.gold,
                    labelStyle: TextStyle(
                      color: _sourceFilter == s ? BrandTheme.bg : BrandTheme.textPrimary,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                    onSelected: (_) {
                      _sourceFilter = s;
                      _load(reset: true);
                    },
                  ),
                  const SizedBox(width: 8),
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
    if (_loading && _invoices.isEmpty) {
      return const LoadingStateView(message: 'Loading invoices...');
    }
    if (_error != null && _invoices.isEmpty) {
      return ErrorStateView(error: _error!, onRetry: () => _load(reset: true));
    }
    if (_invoices.isEmpty) {
      return const EmptyStateView(
        icon: Icons.receipt_long_outlined,
        title: 'No Invoices Found',
        subtitle: 'Generated website and POS invoices will appear here.',
      );
    }

    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: () => _load(reset: true),
      child: ListView.separated(
        controller: _scrollCtrl,
        padding: const EdgeInsets.fromLTRB(14, 4, 14, 24),
        itemCount: _invoices.length + (_loadingMore ? 1 : 0),
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          if (idx >= _invoices.length) {
            return const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator(color: BrandTheme.gold)),
            );
          }
          final inv = _invoices[idx];
          return InkWell(
            onTap: () => _showInvoiceDetails(inv),
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(14),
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
                        Text(
                          '${inv['id']}',
                          style: const TextStyle(
                              color: BrandTheme.textPrimary, fontSize: 14.5, fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '${inv['customer'] ?? 'Customer'} · ${inv['source'] ?? 'WEBSITE'} · ${inv['downloads'] ?? 0} download(s)',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        BrandTheme.formatInr(inv['total'] as num?),
                        style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 4),
                      StatusPill(
                        label: BrandTheme.statusLabel(inv['paymentStatus']?.toString()),
                        color: BrandTheme.statusColor(inv['paymentStatus']?.toString()),
                      ),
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

  void _showInvoiceDetails(Map<String, dynamic> inv) {
    final downloads = ((inv['recentDownloads'] as List?) ?? const []).cast<Map<String, dynamic>>();
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Invoice ${inv['id']}',
                  style: const TextStyle(
                      color: BrandTheme.textPrimary, fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              Text('Order Reference: #${inv['orderNumber'] ?? '-'}',
                  style: const TextStyle(color: BrandTheme.textSecondary)),
              Text('Customer: ${inv['customer'] ?? '-'} (${inv['phone'] ?? ''})',
                  style: const TextStyle(color: BrandTheme.textSecondary)),
              Text('Total Amount: ${BrandTheme.formatInr(inv['total'] as num?)}',
                  style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              if (downloads.isNotEmpty) ...[
                const Text('Recent Customer Downloads',
                    style: TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                for (final d in downloads)
                  Text(
                    '• ${d['customer'] ?? 'Customer'} via ${'${d['type'] ?? 'pdf'}'.toUpperCase()} (${d['downloaded_at']?.toString().substring(0, 16).replaceFirst('T', ' ') ?? ''})',
                    style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                  ),
                const SizedBox(height: 14),
              ],
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                onPressed: () => _downloadAndShare(inv),
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Download & Share PDF'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
