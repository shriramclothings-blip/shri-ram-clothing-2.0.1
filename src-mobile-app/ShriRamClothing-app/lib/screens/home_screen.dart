import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../services/notification_service.dart';
import '../services/update_service.dart';
import '../theme/brand_theme.dart';
import '../widgets/sales_chart.dart';
import '../widgets/state_views.dart';

class HomeScreen extends StatefulWidget {
  final void Function(int tabIndex) onNavigateTab;
  final VoidCallback onOpenPosBilling;
  final VoidCallback onOpenShipmentPortal;
  final VoidCallback onOpenPortals;
  final VoidCallback onOpenInvoices;
  final VoidCallback onOpenCustomers;
  final VoidCallback onOpenLiveAlerts;
  final VoidCallback onOpenIdCardScanner;
  final VoidCallback onOpenDrawer;

  const HomeScreen({
    super.key,
    required this.onNavigateTab,
    required this.onOpenPosBilling,
    required this.onOpenShipmentPortal,
    required this.onOpenPortals,
    required this.onOpenInvoices,
    required this.onOpenCustomers,
    required this.onOpenLiveAlerts,
    required this.onOpenIdCardScanner,
    required this.onOpenDrawer,
  });

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _days = 30;
  Future<Map<String, dynamic>>? _statsFuture;

  @override
  void initState() {
    super.initState();
    _reload();
    ApiClient.refreshTick.addListener(_onGlobalRefresh);
  }

  @override
  void dispose() {
    ApiClient.refreshTick.removeListener(_onGlobalRefresh);
    super.dispose();
  }

  void _onGlobalRefresh() {
    if (mounted) _reload();
  }

  void _reload() {
    setState(() {
      _statsFuture = ApiClient.get('/stats?days=$_days')
          .then((v) => Map<String, dynamic>.from(v as Map));
    });
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    return RefreshIndicator(
      color: BrandTheme.gold,
      backgroundColor: BrandTheme.card,
      onRefresh: () async {
        _reload();
        await NotificationService.pollEvents(suppressAlertsForCurrentTick: true);
      },
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverToBoxAdapter(child: _buildHeader(user)),
          const SliverToBoxAdapter(child: OfflineBanner()),
          SliverToBoxAdapter(
            child: ValueListenableBuilder<UpdateCheckResult?>(
              valueListenable: UpdateService.latestCheck,
              builder: (_, chk, __) {
                if (chk == null || !chk.updateAvailable || chk.latest == null) {
                  return const SizedBox.shrink();
                }
                return Container(
                  margin: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: BrandTheme.gold.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: BrandTheme.gold.withValues(alpha: 0.5)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.system_update, color: BrandTheme.gold, size: 20),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Update v${chk.latest!.versionName} available (${chk.latest!.releaseNumber})',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 12.5, fontWeight: FontWeight.w600),
                        ),
                      ),
                      TextButton(
                        onPressed: () => widget.onNavigateTab(4),
                        child: const Text('Update', style: TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w800)),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
          SliverToBoxAdapter(
            child: FutureBuilder<Map<String, dynamic>>(
              future: _statsFuture,
              builder: (_, snap) {
                if (snap.connectionState == ConnectionState.waiting && !snap.hasData) {
                  return const Padding(
                    padding: EdgeInsets.symmetric(vertical: 64),
                    child: LoadingStateView(message: 'Loading store overview...'),
                  );
                }
                if (snap.hasError && !snap.hasData) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 32),
                    child: ErrorStateView(error: '${snap.error}', onRetry: _reload),
                  );
                }
                final stats = snap.data ?? {};
                return _buildDashboardBody(stats);
              },
            ),
          ),
          const SliverToBoxAdapter(child: SizedBox(height: 24)),
        ],
      ),
    );
  }

  Widget _buildHeader(MobileUser? user) {
    final initials = (user?.name ?? 'SR')
        .trim()
        .split(' ')
        .where((w) => w.isNotEmpty)
        .take(2)
        .map((w) => w[0].toUpperCase())
        .join();

    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF211B16), BrandTheme.bg],
        ),
      ),
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              InkWell(
                onTap: widget.onOpenDrawer,
                borderRadius: BorderRadius.circular(22),
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: BrandTheme.card,
                    shape: BoxShape.circle,
                    border: Border.all(color: BrandTheme.borderStrong),
                  ),
                  child: const Icon(Icons.menu, color: BrandTheme.textPrimary, size: 20),
                ),
              ),
              const SizedBox(width: 12),
              const BrandMonogram(size: 36),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    Text(
                      'Shri Ram Clothings',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: BrandTheme.textPrimary,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        fontFamily: 'Georgia',
                      ),
                    ),
                    Text(
                      'ADMIN PANEL',
                      style: TextStyle(
                        color: BrandTheme.goldMuted,
                        fontSize: 9.5,
                        letterSpacing: 2.0,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
              ValueListenableBuilder<int>(
                valueListenable: NotificationService.unreadCount,
                builder: (_, unread, __) => Stack(
                  clipBehavior: Clip.none,
                  children: [
                    InkWell(
                      onTap: () {
                        NotificationService.clearUnread();
                        widget.onOpenLiveAlerts();
                      },
                      borderRadius: BorderRadius.circular(22),
                      child: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: BrandTheme.card,
                          shape: BoxShape.circle,
                          border: Border.all(color: BrandTheme.borderStrong),
                        ),
                        child: const Icon(Icons.notifications_none,
                            color: BrandTheme.textPrimary, size: 20),
                      ),
                    ),
                    if (unread > 0)
                      Positioned(
                        right: -2,
                        top: -2,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                          decoration: const BoxDecoration(
                            color: BrandTheme.crimson,
                            borderRadius: BorderRadius.all(Radius.circular(10)),
                          ),
                          child: Text(
                            unread > 99 ? '99+' : '$unread',
                            style: const TextStyle(
                                color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Column(
                children: [
                  Stack(
                    children: [
                      CircleAvatar(
                        radius: 19,
                        backgroundColor: BrandTheme.cardSoft,
                        backgroundImage: (user?.avatarUrl != null && user!.avatarUrl!.isNotEmpty)
                            ? NetworkImage(user.avatarUrl!)
                            : null,
                        child: (user?.avatarUrl == null || user!.avatarUrl!.isEmpty)
                            ? Text(initials.isEmpty ? 'SR' : initials,
                                style: const TextStyle(
                                    color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 13))
                            : null,
                      ),
                      Positioned(
                        right: 0,
                        bottom: 0,
                        child: Container(
                          width: 10,
                          height: 10,
                          decoration: BoxDecoration(
                            color: BrandTheme.emerald,
                            shape: BoxShape.circle,
                            border: Border.all(color: BrandTheme.bg, width: 1.5),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 18),
          Text(
            'Welcome Back,',
            style: TextStyle(
              color: BrandTheme.textSecondary.withValues(alpha: 0.9),
              fontSize: 14.5,
            ),
          ),
          const SizedBox(height: 2),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      user?.name ?? 'Store Owner',
                      style: const TextStyle(
                        color: BrandTheme.textPrimary,
                        fontSize: 25,
                        fontWeight: FontWeight.w700,
                        fontFamily: 'Georgia',
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Container(width: 24, height: 1.6, color: BrandTheme.goldMuted),
                        const SizedBox(width: 8),
                        const Expanded(
                          child: Text(
                            'Grow Your Business. Manage with Ease.',
                            style: TextStyle(color: BrandTheme.gold, fontSize: 12.5),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: BrandTheme.card,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: BrandTheme.borderStrong),
                ),
                child: Text(
                  BrandTheme.roleLabel(user?.role),
                  style: const TextStyle(
                      color: BrandTheme.gold, fontSize: 11, fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildDashboardBody(Map<String, dynamic> stats) {
    final canViewFinancials = stats['canViewFinancials'] == true;
    final totalOrders = (stats['totalOrders'] as num?)?.toInt() ?? 0;
    final totalSales = (stats['totalSales'] as num?)?.toDouble() ?? 0.0;
    final todaySales = (stats['todaySales'] as num?)?.toDouble() ?? 0.0;
    final totalCustomers = (stats['totalCustomers'] as num?)?.toInt() ?? 0;
    final products = (stats['products'] as num?)?.toInt() ?? 0;
    final onlineToday = (stats['onlineOrders'] as num?)?.toInt() ?? 0;
    final posToday = (stats['posSales'] as num?)?.toInt() ?? 0;
    final periodRev = (stats['periodRevenue'] as num?)?.toDouble() ?? 0.0;
    final revChange = (stats['salesChangePct'] as num?)?.toDouble() ?? 0.0;
    final ordChange = (stats['ordersChangePct'] as num?)?.toDouble() ?? 0.0;
    final custChange = (stats['customersChangePct'] as num?)?.toDouble() ?? 0.0;
    final prodChange = (stats['productsChangePct'] as num?)?.toDouble() ?? 0.0;
    final series = ((stats['series'] as List?) ?? const []).cast<Map<String, dynamic>>();
    final recentOrders = ((stats['recentOrders'] as List?) ?? const []).cast<Map<String, dynamic>>();

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // 4 KPI Cards Row (mirrors reference image)
          Row(
            children: [
              Expanded(
                child: _KpiMiniCard(
                  icon: Icons.shopping_bag_outlined,
                  value: '$totalOrders',
                  label: 'Total Orders',
                  delta: ordChange,
                  seed: 0.3,
                  onTap: () => widget.onNavigateTab(1),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _KpiMiniCard(
                  icon: Icons.currency_rupee,
                  value: canViewFinancials
                      ? BrandTheme.formatInr(totalSales, compact: true)
                      : '$posToday POS',
                  label: canViewFinancials ? 'Total Sales' : "Today's POS",
                  delta: canViewFinancials ? revChange : 0,
                  seed: 0.7,
                  onTap: () => widget.onOpenInvoices(),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _KpiMiniCard(
                  icon: Icons.groups_outlined,
                  value: '$totalCustomers',
                  label: 'Customers',
                  delta: custChange,
                  seed: 0.5,
                  onTap: () => widget.onOpenCustomers(),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _KpiMiniCard(
                  icon: Icons.inventory_2_outlined,
                  value: '$products',
                  label: 'Products',
                  delta: prodChange,
                  seed: 0.4,
                  onTap: () => widget.onNavigateTab(3),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Today's live counter strip (Online vs POS)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: BrandTheme.border),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  canViewFinancials
                      ? "Today: ${BrandTheme.formatInr(todaySales)}"
                      : "Today's Activity",
                  style: const TextStyle(
                      color: BrandTheme.gold, fontWeight: FontWeight.w700, fontSize: 13),
                ),
                Text(
                  '$onlineToday Online  •  $posToday POS Bills',
                  style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5),
                ),
              ],
            ),
          ),

          // Sales Overview Chart Card (permission-gated)
          if (canViewFinancials) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: BrandTheme.borderStrong),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.bar_chart_rounded, color: BrandTheme.gold, size: 20),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Sales Overview',
                          style: TextStyle(
                              color: BrandTheme.textPrimary,
                              fontSize: 16,
                              fontWeight: FontWeight.w600),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        decoration: BoxDecoration(
                          color: BrandTheme.cardSoft,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: BrandTheme.border),
                        ),
                        child: DropdownButtonHideUnderline(
                          child: DropdownButton<int>(
                            value: _days,
                            dropdownColor: BrandTheme.cardSoft,
                            iconEnabledColor: BrandTheme.gold,
                            style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 12),
                            items: const [
                              DropdownMenuItem(value: 7, child: Text('Last 7 Days')),
                              DropdownMenuItem(value: 30, child: Text('Last 30 Days')),
                            ],
                            onChanged: (v) {
                              if (v != null && v != _days) {
                                _days = v;
                                _reload();
                              }
                            },
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    BrandTheme.formatInr(periodRev),
                    style: const TextStyle(
                      color: BrandTheme.textPrimary,
                      fontSize: 28,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.5,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Row(
                    children: [
                      Icon(
                        revChange >= 0 ? Icons.arrow_upward : Icons.arrow_downward,
                        size: 13,
                        color: revChange >= 0 ? BrandTheme.emerald : BrandTheme.crimson,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '${revChange >= 0 ? '+' : ''}${revChange.toStringAsFixed(1)}% vs previous period',
                        style: TextStyle(
                          color: revChange >= 0 ? const Color(0xFF5BD775) : BrandTheme.crimson,
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SalesChart(series: series),
                ],
              ),
            ),
          ],

          const SizedBox(height: 16),
          Row(
            children: [
              const Icon(Icons.bolt_outlined, color: BrandTheme.gold, size: 18),
              const SizedBox(width: 6),
              const Expanded(
                child: Text(
                  'Quick Actions',
                  style: TextStyle(
                      color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w600),
                ),
              ),
              TextButton(
                onPressed: () => widget.onNavigateTab(4),
                child: const Text('View All →',
                    style: TextStyle(color: BrandTheme.gold, fontSize: 12.5)),
              ),
            ],
          ),
          const SizedBox(height: 6),
          GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 1.55,
            children: [
              _QuickActionTile(
                icon: Icons.point_of_sale_outlined,
                label: 'Billing\nPOS',
                onTap: widget.onOpenPosBilling,
              ),
              _QuickActionTile(
                icon: Icons.local_shipping_outlined,
                label: 'Shipment\nPortal',
                onTap: widget.onOpenShipmentPortal,
              ),
              _QuickActionTile(
                icon: Icons.hub_outlined,
                label: 'Email & WA\nPortals',
                onTap: widget.onOpenPortals,
              ),
              _QuickActionTile(
                icon: Icons.assignment_outlined,
                label: 'Manage\nOrders',
                onTap: () => widget.onNavigateTab(1),
              ),
              _QuickActionTile(
                icon: Icons.inventory_2_outlined,
                label: 'Manage\nProducts',
                onTap: () => widget.onNavigateTab(3),
              ),
              _QuickActionTile(
                icon: Icons.qr_code_scanner,
                label: 'Scan &\nVerify',
                onTap: () => widget.onNavigateTab(2),
              ),
              _QuickActionTile(
                icon: Icons.badge_outlined,
                label: 'ID Card\nScanner',
                onTap: widget.onOpenIdCardScanner,
              ),
              _QuickActionTile(
                icon: Icons.receipt_long_outlined,
                label: 'Invoices\n& Bills',
                onTap: widget.onOpenInvoices,
              ),
              _QuickActionTile(
                icon: Icons.people_outline,
                label: 'Customer\nDirectory',
                onTap: widget.onOpenCustomers,
              ),
              _QuickActionTile(
                icon: Icons.notifications_active_outlined,
                label: 'Live\nAlerts',
                onTap: widget.onOpenLiveAlerts,
              ),
            ],
          ),

          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: BrandTheme.border),
            ),
            child: Column(
              children: [
                Row(
                  children: [
                    const Icon(Icons.access_time, color: BrandTheme.gold, size: 18),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Recent Orders',
                        style: TextStyle(
                            color: BrandTheme.textPrimary,
                            fontSize: 15.5,
                            fontWeight: FontWeight.w600),
                      ),
                    ),
                    TextButton(
                      onPressed: () => widget.onNavigateTab(1),
                      child: const Text('View All →',
                          style: TextStyle(color: BrandTheme.gold, fontSize: 12)),
                    ),
                  ],
                ),
                const Divider(color: BrandTheme.border, height: 14),
                if (recentOrders.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 18),
                    child: Text('No recent orders yet.',
                        style: TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
                  )
                else
                  for (final o in recentOrders)
                    InkWell(
                      onTap: () => widget.onNavigateTab(1),
                      borderRadius: BorderRadius.circular(10),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                color: BrandTheme.cardSoft,
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: BrandTheme.border),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: (o['thumbUrl'] != null && '${o['thumbUrl']}'.isNotEmpty)
                                  ? Image.network(
                                      '${o['thumbUrl']}',
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) => const Icon(
                                        Icons.checkroom,
                                        color: BrandTheme.goldMuted,
                                        size: 20,
                                      ),
                                    )
                                  : const Icon(Icons.checkroom,
                                      color: BrandTheme.goldMuted, size: 20),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '#${o['orderNumber'] ?? o['id']}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: BrandTheme.textPrimary,
                                      fontWeight: FontWeight.w600,
                                      fontSize: 13.5,
                                    ),
                                  ),
                                  Text(
                                    '${o['customer'] ?? 'Customer'} · ${o['channel'] ?? 'WEBSITE'}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        color: BrandTheme.textSecondary, fontSize: 11.5),
                                  ),
                                ],
                              ),
                            ),
                            if (canViewFinancials) ...[
                              Text(
                                BrandTheme.formatInr(o['total'] as num?),
                                style: const TextStyle(
                                  color: BrandTheme.textPrimary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13.5,
                                ),
                              ),
                              const SizedBox(width: 8),
                            ],
                            StatusPill(
                              label: BrandTheme.statusLabel(o['status']?.toString()),
                              color: BrandTheme.statusColor(o['status']?.toString()),
                            ),
                          ],
                        ),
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

class _KpiMiniCard extends StatelessWidget {
  final IconData icon;
  final String value;
  final String label;
  final double delta;
  final double seed;
  final VoidCallback onTap;

  const _KpiMiniCard({
    required this.icon,
    required this.value,
    required this.label,
    required this.delta,
    required this.seed,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final pos = delta >= 0;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [BrandTheme.cardSoft, BrandTheme.card],
          ),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: BrandTheme.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 26,
              child: CustomPaint(painter: MiniSparkPainter(seed: seed)),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(9, 10, 9, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: BrandTheme.gold.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(icon, size: 15, color: BrandTheme.gold),
                  ),
                  const SizedBox(height: 8),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      value,
                      style: const TextStyle(
                        color: BrandTheme.textPrimary,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 10.5),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${pos ? '↑ +' : '↓ '}${delta.toStringAsFixed(1)}%',
                    style: TextStyle(
                      color: pos ? const Color(0xFF5BD775) : BrandTheme.crimson,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickActionTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _QuickActionTile({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: BrandTheme.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: BrandTheme.border),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: BrandTheme.gold.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(icon, size: 16, color: BrandTheme.gold),
            ),
            const SizedBox(width: 7),
            Expanded(
              child: Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  color: BrandTheme.textPrimary,
                  fontSize: 11,
                  height: 1.15,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            const Icon(Icons.chevron_right, size: 15, color: BrandTheme.textSecondary),
          ],
        ),
      ),
    );
  }
}
