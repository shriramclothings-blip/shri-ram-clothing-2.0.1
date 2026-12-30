import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../services/notification_service.dart';
import '../services/staff_call_service.dart';
import '../services/update_service.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';
import 'customers_screen.dart';
import 'id_card_scanner_screen.dart';
import 'invoices_screen.dart';
import 'portals_screen.dart';
import 'pos_billing_screen.dart';
import 'shipment_portal_screen.dart';

class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    return Scaffold(
      appBar: AppBar(title: const Text('Operations & Settings')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: BrandTheme.borderStrong),
            ),
            child: Row(
              children: [
                const BrandMonogram(size: 48),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(user?.name ?? 'Staff Member',
                          style: const TextStyle(
                              color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w700)),
                      Text('${user?.email ?? ''}',
                          style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
                      const SizedBox(height: 6),
                      StatusPill(label: BrandTheme.roleLabel(user?.role), color: BrandTheme.gold),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          _menuTile(
            context,
            icon: Icons.badge_outlined,
            title: 'ID Card Scanner & History',
            subtitle: 'Verify employee QR & barcodes, live status & logs',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const IdCardScannerScreen())),
          ),
          _menuTile(
            context,
            icon: Icons.point_of_sale_outlined,
            title: 'Billing POS & Returns',
            subtitle: 'Create store bills, edit item prices & send WA/Email',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PosBillingScreen())),
          ),
          _menuTile(
            context,
            icon: Icons.local_shipping_outlined,
            title: 'Shipment & Fulfilment Portal',
            subtitle: 'Verify orders, pick barcodes, pack, labels & dispatch',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ShipmentPortalScreen())),
          ),
          _menuTile(
            context,
            icon: Icons.hub_outlined,
            title: 'Email, WhatsApp, Support & Influencers',
            subtitle: 'Send emails/WhatsApp, reply tickets & track referrals',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PortalsScreen())),
          ),
          _menuTile(
            context,
            icon: Icons.receipt_long_outlined,
            title: 'Invoices & Billing',
            subtitle: 'View online & POS bills, downloads & share PDFs',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const InvoicesScreen())),
          ),
          _menuTile(
            context,
            icon: Icons.people_outline,
            title: 'Customer Directory',
            subtitle: 'Search customers, order counts & spend',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CustomersScreen())),
          ),
          _menuTile(
            context,
            icon: Icons.notifications_active_outlined,
            title: 'Live Activity Alerts',
            subtitle: 'Full history of orders, POS sales, stock & downloads',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const EventsHistoryScreen())),
          ),
          if (user?.hasAny(['erp.view_audit_logs']) ?? false)
            _menuTile(
              context,
              icon: Icons.verified_user_outlined,
              title: 'Staff Audit Log',
              subtitle: 'Review staff logins, scans & inventory updates',
              onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AuditLogsScreen())),
            ),
          const Divider(color: BrandTheme.border, height: 28),
          _menuTile(
            context,
            icon: Icons.system_update_alt,
            title: 'App Updates (Self-Update)',
            subtitle: 'Check GitHub releases & install latest APK directly',
            onTap: () => _openAppUpdateDialog(context),
          ),
          _menuTile(
            context,
            icon: Icons.notifications_paused_outlined,
            title: 'Push Notification Diagnostics',
            subtitle: 'Check closed-app FCM push, battery settings & server test',
            onTap: () => _openNotificationDiagnostics(context),
          ),
          _menuTile(
            context,
            icon: Icons.volume_up_outlined,
            title: 'Test Shop Alert & Chime',
            subtitle: 'Plays the "srk_alerts" custom notification chime',
            onTap: () async {
              await NotificationService.showTestAlert();
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Test alert sent with shop chime')),
                );
              }
            },
          ),
          _menuTile(
            context,
            icon: Icons.cloud_done_outlined,
            title: 'Connected Server',
            subtitle: ApiClient.serverUrl,
            onTap: () => _editServerDialog(context),
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: BrandTheme.crimson,
              side: BorderSide(color: BrandTheme.crimson.withValues(alpha: 0.6)),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: () async {
              NotificationService.stopPollingLoop();
              StaffCallService.disconnect();
              await ApiClient.logout(fcmToken: NotificationService.currentFcmToken);
            },
            icon: const Icon(Icons.logout),
            label: const Text('Sign Out', style: TextStyle(fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }

  Widget _menuTile(BuildContext context,
      {required IconData icon,
      required String title,
      required String subtitle,
      required VoidCallback onTap}) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: BrandTheme.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: BrandTheme.border),
      ),
      child: ListTile(
        leading: Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: BrandTheme.gold.withValues(alpha: 0.14),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, color: BrandTheme.gold, size: 20),
        ),
        title: Text(title,
            style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
        subtitle: Text(subtitle, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
        trailing: const Icon(Icons.chevron_right, color: BrandTheme.textSecondary),
        onTap: onTap,
      ),
    );
  }

  void _openAppUpdateDialog(BuildContext context) {
    UpdateCheckResult? result;
    String? err;
    bool checking = true;
    bool downloading = false;
    double? progress;
    bool startedCheck = false;

    showDialog<void>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, setDlg) {
          if (!startedCheck) {
            startedCheck = true;
            UpdateService.checkForUpdates().then((r) {
              if (c.mounted) {
                setDlg(() {
                  result = r;
                  checking = false;
                });
              }
            }).catchError((e) {
              if (c.mounted) {
                setDlg(() {
                  err = '$e';
                  checking = false;
                });
              }
            });
          }

          return AlertDialog(
            title: const Text('App Software Update'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (checking)
                  const Row(
                    children: [
                      SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: BrandTheme.gold)),
                      SizedBox(width: 12),
                      Text('Checking latest release...'),
                    ],
                  )
                else if (err != null)
                  Text('Update check error: $err', style: const TextStyle(color: BrandTheme.crimson))
                else if (result != null) ...[
                  Text('Installed: v${result!.currentVersionName} (Build ${result!.currentVersionCode})',
                      style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
                  const SizedBox(height: 6),
                  if (result!.updateAvailable && result!.latest != null) ...[
                    Text('Latest Available: v${result!.latest!.versionName} (${result!.latest!.releaseNumber})',
                        style: const TextStyle(color: BrandTheme.gold, fontWeight: FontWeight.w700)),
                    if (result!.latest!.releaseNotes.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(result!.latest!.releaseNotes, style: const TextStyle(fontSize: 12.5, color: BrandTheme.textSecondary)),
                    ],
                    if (downloading) ...[
                      const SizedBox(height: 12),
                      LinearProgressIndicator(value: progress, color: BrandTheme.gold, backgroundColor: BrandTheme.cardSoft),
                      const SizedBox(height: 6),
                      Text(
                        progress != null ? 'Downloading APK ${(progress! * 100).toStringAsFixed(0)}%...' : 'Downloading APK...',
                        style: const TextStyle(fontSize: 12, color: BrandTheme.gold),
                      ),
                    ],
                  ] else
                    const Text('You are running the latest version!', style: TextStyle(color: BrandTheme.emerald, fontWeight: FontWeight.w600)),
                ],
              ],
            ),
            actions: [
              TextButton(onPressed: downloading ? null : () => Navigator.pop(c), child: const Text('Close')),
              if (!checking && result?.updateAvailable == true && result?.latest != null)
                FilledButton.icon(
                  style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                  onPressed: downloading
                      ? null
                      : () async {
                          setDlg(() {
                            downloading = true;
                            progress = 0;
                            err = null;
                          });
                          try {
                            final res = await UpdateService.downloadAndInstall(
                              result!.latest!,
                              onProgress: (rec, tot) {
                                if (c.mounted && tot != null && tot > 0) {
                                  setDlg(() => progress = rec / tot);
                                }
                              },
                            );
                            if (c.mounted) {
                              setDlg(() => downloading = false);
                              if (res['needsPermission'] == true) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Allow "Install unknown apps" in Settings, then tap Install again.')),
                                );
                              } else {
                                Navigator.pop(c);
                              }
                            }
                          } catch (e) {
                            if (c.mounted) {
                              setDlg(() {
                                downloading = false;
                                err = '$e';
                              });
                            }
                          }
                        },
                  icon: const Icon(Icons.download_for_offline_outlined),
                  label: Text(downloading ? 'Downloading...' : 'Download & Install'),
                ),
            ],
          );
        },
      ),
    );
  }

  void _openNotificationDiagnostics(BuildContext context) {
    Map<String, dynamic>? srv;
    bool? ignoringBattery;
    bool loading = true;
    String? err;
    bool started = false;

    showDialog<void>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, setDlg) {
          if (!started) {
            started = true;
            Future.wait([
              ApiClient.get('/notifications/status').then((v) => Map<String, dynamic>.from(v as Map)),
              UpdateService.isIgnoringBatteryOptimizations(),
            ]).then((res) {
              if (c.mounted) {
                setDlg(() {
                  srv = res[0] as Map<String, dynamic>;
                  ignoringBattery = res[1] as bool;
                  loading = false;
                });
              }
            }).catchError((e) {
              if (c.mounted) {
                setDlg(() {
                  err = '$e';
                  loading = false;
                });
              }
            });
          }

          return AlertDialog(
            title: const Text('Closed-App Push Diagnostics'),
            content: SingleChildScrollView(
              child: loading
                  ? const Center(child: CircularProgressIndicator(color: BrandTheme.gold))
                  : err != null
                      ? Text('$err', style: const TextStyle(color: BrandTheme.crimson))
                      : Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _diagRow('Server Firebase Key', srv?['fcmConfigured'] == true ? 'Configured' : 'Missing on Backend',
                                srv?['fcmConfigured'] == true ? BrandTheme.emerald : BrandTheme.crimson),
                            _diagRow('App Firebase SDK', NotificationService.firebaseInitialized ? 'Active' : 'Missing google-services.json',
                                NotificationService.firebaseInitialized ? BrandTheme.emerald : BrandTheme.crimson),
                            _diagRow('Device Token Registered', '${srv?['activeDevicesForUser'] ?? 0} device(s)',
                                ((srv?['activeDevicesForUser'] as num?) ?? 0) > 0 ? BrandTheme.emerald : BrandTheme.amber),
                            _diagRow('Battery Unrestricted', ignoringBattery == true ? 'Yes (Recommended)' : 'Restricted (Delayed when closed)',
                                ignoringBattery == true ? BrandTheme.emerald : BrandTheme.amber),
                            if (srv?['setupHint'] != null) ...[
                              const SizedBox(height: 10),
                              Text('${srv!['setupHint']}', style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                            ],
                            const SizedBox(height: 12),
                            OutlinedButton.icon(
                              onPressed: () => UpdateService.openBatterySettings(),
                              icon: const Icon(Icons.battery_saver, size: 17, color: BrandTheme.gold),
                              label: const Text('Open Battery Optimization Settings'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () => UpdateService.openNotificationSettings(),
                              icon: const Icon(Icons.notifications_outlined, size: 17, color: BrandTheme.gold),
                              label: const Text('Open Notification Channel Settings'),
                            ),
                          ],
                        ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(c), child: const Text('Close')),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
                onPressed: () async {
                  await ApiClient.post('/events/test', {});
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Test event dispatched to Firebase + Notification Feed')),
                    );
                  }
                },
                child: const Text('Send Server Test'),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _diagRow(String label, String val, Color c) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
            Flexible(
              child: Text(val, textAlign: TextAlign.end, style: TextStyle(color: c, fontWeight: FontWeight.w700, fontSize: 12.5)),
            ),
          ],
        ),
      );

  void _editServerDialog(BuildContext context) {
    final ctrl = TextEditingController(text: ApiClient.serverUrl);
    showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Server Address'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(labelText: 'HTTPS Server URL'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
            onPressed: () async {
              try {
                await ApiClient.saveServerUrl(ctrl.text);
                if (c.mounted) Navigator.pop(c);
                ApiClient.refreshTick.value++;
              } catch (e) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                }
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }
}

class EventsHistoryScreen extends StatefulWidget {
  const EventsHistoryScreen({super.key});

  @override
  State<EventsHistoryScreen> createState() => _EventsHistoryScreenState();
}

class _EventsHistoryScreenState extends State<EventsHistoryScreen> {
  Future<List<Map<String, dynamic>>>? _future;

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _load() {
    setState(() {
      _future = ApiClient.get('/events?after=0&limit=50').then((v) {
        final list = ((v as Map)['events'] as List?) ?? const [];
        return list.cast<Map<String, dynamic>>().reversed.toList();
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Live Shop Activity')),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _future,
        builder: (_, s) {
          if (s.connectionState == ConnectionState.waiting) {
            return const LoadingStateView(message: 'Loading live events...');
          }
          if (s.hasError) return ErrorStateView(error: '${s.error}', onRetry: _load);
          final list = s.data ?? const [];
          if (list.isEmpty) {
            return const EmptyStateView(
              icon: Icons.notifications_none,
              title: 'No Activity Yet',
              subtitle: 'Website orders, POS bills, and invoice downloads will stream here.',
            );
          }
          return RefreshIndicator(
            color: BrandTheme.gold,
            onRefresh: () async => _load(),
            child: ListView.separated(
              padding: const EdgeInsets.all(14),
              itemCount: list.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) {
                final e = list[i];
                return Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: BrandTheme.card,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: BrandTheme.border),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.notifications_active_outlined, color: BrandTheme.gold, size: 22),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${e['title'] ?? ''}',
                                style: const TextStyle(
                                    color: BrandTheme.textPrimary, fontWeight: FontWeight.w600)),
                            const SizedBox(height: 2),
                            Text('${e['message'] ?? ''}',
                                style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
                          ],
                        ),
                      ),
                      StatusPill(
                        label: '${e['source'] ?? 'system'}'.toUpperCase(),
                        color: BrandTheme.goldMuted,
                      ),
                    ],
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}

class AuditLogsScreen extends StatefulWidget {
  const AuditLogsScreen({super.key});

  @override
  State<AuditLogsScreen> createState() => _AuditLogsScreenState();
}

class _AuditLogsScreenState extends State<AuditLogsScreen> {
  Future<List<Map<String, dynamic>>>? _future;

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _load() {
    setState(() {
      _future = ApiClient.get('/audit-logs?page=1&limit=40').then((v) {
        final list = ((v as Map)['logs'] as List?) ?? const [];
        return list.cast<Map<String, dynamic>>();
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Staff Audit Log')),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _future,
        builder: (_, s) {
          if (s.connectionState == ConnectionState.waiting) {
            return const LoadingStateView(message: 'Loading audit trail...');
          }
          if (s.hasError) return ErrorStateView(error: '${s.error}', onRetry: _load);
          final list = s.data ?? const [];
          if (list.isEmpty) {
            return const EmptyStateView(
              icon: Icons.verified_user_outlined,
              title: 'No Audit Events',
              subtitle: 'Staff changes will appear here.',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(14),
            itemCount: list.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (_, i) {
              final l = list[i];
              return ListTile(
                tileColor: BrandTheme.card,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: const BorderSide(color: BrandTheme.border),
                ),
                title: Text('${l['action'] ?? ''}',
                    style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600)),
                subtitle: Text('${l['actor_name'] ?? 'System'} · ${l['details'] ?? ''}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
              );
            },
          );
        },
      ),
    );
  }
}
