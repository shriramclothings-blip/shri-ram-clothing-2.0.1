import 'package:flutter/material.dart';
import 'screens/customers_screen.dart';
import 'screens/home_screen.dart';
import 'screens/id_card_scanner_screen.dart';
import 'screens/invoices_screen.dart';
import 'screens/login_screen.dart';
import 'screens/more_screen.dart';
import 'screens/orders_screen.dart';
import 'screens/portals_screen.dart';
import 'screens/pos_billing_screen.dart';
import 'screens/products_screen.dart';
import 'screens/scanner_screen.dart';
import 'screens/shipment_portal_screen.dart';
import 'screens/staff_call_screen.dart';
import 'services/api_client.dart';
import 'services/notification_service.dart';
import 'services/staff_call_service.dart';
import 'services/update_service.dart';
import 'theme/brand_theme.dart';
import 'widgets/state_views.dart';

final GlobalKey<ScaffoldMessengerState> rootMessengerKey = GlobalKey<ScaffoldMessengerState>();
final GlobalKey<NavigatorState> rootNavigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await NotificationService.initStartup();
  await ApiClient.restoreSession();

  runApp(const ShriRamAdminApp());

  StaffCallService.onOpenIncomingScreen = () {
    final nav = rootNavigatorKey.currentState;
    if (nav != null) {
      nav.push(MaterialPageRoute(builder: (_) => const StaffCallScreen()));
    }
  };

  if (ApiClient.isAuthenticated) {
    NotificationService.ensureFirebaseRegistered();
    NotificationService.startPollingLoop();
    StaffCallService.connect();
    UpdateService.checkForUpdates(silent: true);
  }
}

class ShriRamAdminApp extends StatelessWidget {
  const ShriRamAdminApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: "Shri Ram Clothing's Admin",
      debugShowCheckedModeBanner: false,
      navigatorKey: rootNavigatorKey,
      scaffoldMessengerKey: rootMessengerKey,
      theme: BrandTheme.buildTheme(),
      home: ValueListenableBuilder<int>(
        valueListenable: ApiClient.sessionTick,
        builder: (_, __, ___) {
          return ApiClient.isAuthenticated ? const MainShell() : const LoginScreen();
        },
      ),
    );
  }
}

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  final _scaffoldKey = GlobalKey<ScaffoldState>();
  int _tabIndex = 0;

  void _openPosBilling() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PosBillingScreen()));
  }

  void _openShipmentPortal() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ShipmentPortalScreen()));
  }

  void _openPortals() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const PortalsScreen()));
  }

  void _openInvoices() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InvoicesScreen()));
  }

  void _openCustomers() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CustomersScreen()));
  }

  void _openLiveAlerts() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const EventsHistoryScreen()));
  }

  void _openIdCardScanner() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const IdCardScannerScreen()));
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    return Scaffold(
      key: _scaffoldKey,
      drawer: Drawer(
        backgroundColor: BrandTheme.bgElevated,
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 16, 18, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const BrandWordmark(height: 34),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        const BrandMonogram(size: 38),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(user?.name ?? 'Staff',
                                  style: const TextStyle(
                                      color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 15)),
                              Text(BrandTheme.roleLabel(user?.role),
                                  style: const TextStyle(color: BrandTheme.gold, fontSize: 12)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const Divider(color: BrandTheme.border),
              Expanded(
                child: ListView(
                  padding: EdgeInsets.zero,
                  children: [
                    _drawerItem(Icons.dashboard_outlined, 'Dashboard', () {
                      Navigator.pop(context);
                      setState(() => _tabIndex = 0);
                    }),
                    _drawerItem(Icons.point_of_sale_outlined, 'Billing POS', () {
                      Navigator.pop(context);
                      _openPosBilling();
                    }),
                    _drawerItem(Icons.local_shipping_outlined, 'Shipment Portal', () {
                      Navigator.pop(context);
                      _openShipmentPortal();
                    }),
                    _drawerItem(Icons.hub_outlined, 'Email, WA & Support Portals', () {
                      Navigator.pop(context);
                      _openPortals();
                    }),
                    _drawerItem(Icons.shopping_bag_outlined, 'Orders', () {
                      Navigator.pop(context);
                      setState(() => _tabIndex = 1);
                    }),
                    _drawerItem(Icons.qr_code_scanner, 'Scan & Verify', () {
                      Navigator.pop(context);
                      setState(() => _tabIndex = 2);
                    }),
                    _drawerItem(Icons.badge_outlined, 'ID Card Scanner', () {
                      Navigator.pop(context);
                      _openIdCardScanner();
                    }),
                    _drawerItem(Icons.checkroom_outlined, 'Products', () {
                      Navigator.pop(context);
                      setState(() => _tabIndex = 3);
                    }),
                    _drawerItem(Icons.receipt_long_outlined, 'Invoices & Billing', () {
                      Navigator.pop(context);
                      _openInvoices();
                    }),
                    _drawerItem(Icons.people_outline, 'Customers', () {
                      Navigator.pop(context);
                      _openCustomers();
                    }),
                    _drawerItem(Icons.notifications_active_outlined, 'Live Alerts', () {
                      Navigator.pop(context);
                      _openLiveAlerts();
                    }),
                  ],
                ),
              ),
              const Divider(color: BrandTheme.border),
              _drawerItem(Icons.logout, 'Sign Out', () async {
                Navigator.pop(context);
                NotificationService.stopPollingLoop();
                await ApiClient.logout(fcmToken: NotificationService.currentFcmToken);
              }, color: BrandTheme.crimson),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: IndexedStack(
          index: _tabIndex,
          children: [
            HomeScreen(
              onNavigateTab: (i) => setState(() => _tabIndex = i),
              onOpenPosBilling: _openPosBilling,
              onOpenShipmentPortal: _openShipmentPortal,
              onOpenPortals: _openPortals,
              onOpenInvoices: _openInvoices,
              onOpenCustomers: _openCustomers,
              onOpenLiveAlerts: _openLiveAlerts,
              onOpenIdCardScanner: _openIdCardScanner,
              onOpenDrawer: () => _scaffoldKey.currentState?.openDrawer(),
            ),
            const OrdersScreen(),
            ScannerScreen(isActive: _tabIndex == 2),
            const ProductsScreen(),
            const MoreScreen(),
          ],
        ),
      ),
      bottomNavigationBar: _LuxuryBottomBar(
        currentIndex: _tabIndex,
        onTap: (i) => setState(() => _tabIndex = i),
      ),
    );
  }

  Widget _drawerItem(IconData icon, String title, VoidCallback onTap, {Color? color}) {
    return ListTile(
      leading: Icon(icon, color: color ?? BrandTheme.gold),
      title: Text(title, style: TextStyle(color: color ?? BrandTheme.textPrimary, fontSize: 14)),
      onTap: onTap,
    );
  }
}

class _LuxuryBottomBar extends StatelessWidget {
  final int currentIndex;
  final void Function(int) onTap;

  const _LuxuryBottomBar({required this.currentIndex, required this.onTap});

  static const _items = [
    (Icons.home_rounded, 'Dashboard'),
    (Icons.shopping_cart_outlined, 'Orders'),
    (Icons.qr_code_scanner_rounded, 'Scan'),
    (Icons.inventory_2_outlined, 'Products'),
    (Icons.grid_view_rounded, 'More'),
  ];

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: BrandTheme.bgElevated,
        border: Border(top: BorderSide(color: BrandTheme.border)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: List.generate(_items.length, (idx) {
              final active = idx == currentIndex;
              final item = _items[idx];
              return Expanded(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onTap(idx),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    margin: const EdgeInsets.symmetric(horizontal: 3),
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    decoration: BoxDecoration(
                      color: active ? BrandTheme.creamPill : Colors.transparent,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          item.$1,
                          size: 21,
                          color: active ? BrandTheme.bg : BrandTheme.textSecondary,
                        ),
                        const SizedBox(height: 3),
                        Text(
                          item.$2,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: active ? BrandTheme.bg : BrandTheme.textSecondary,
                            fontSize: 10.5,
                            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }
}
