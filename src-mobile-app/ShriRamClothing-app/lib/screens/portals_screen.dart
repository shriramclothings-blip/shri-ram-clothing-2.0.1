import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class PortalsScreen extends StatefulWidget {
  final int initialTab;
  const PortalsScreen({super.key, this.initialTab = 0});

  @override
  State<PortalsScreen> createState() => _PortalsScreenState();
}

class _PortalsScreenState extends State<PortalsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  Map<String, dynamic> _summary = {};

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 4, vsync: this, initialIndex: widget.initialTab);
    _loadSummary();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadSummary() async {
    try {
      final res = await ApiClient.get('/portals/summary') as Map<String, dynamic>;
      if (mounted) setState(() => _summary = res);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.currentUser;
    if (user == null || !user.hasAny(['erp.manage_orders', 'erp.manage_pos', 'erp.manage_finance'])) {
      return const AccessDeniedView(feature: 'Business Portals');
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Shri Ram Portals'),
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          indicatorColor: BrandTheme.gold,
          labelColor: BrandTheme.gold,
          unselectedLabelColor: BrandTheme.textSecondary,
          tabs: [
            Tab(text: 'Email (${(_summary['email'] as Map?)?['sent_24h'] ?? 0})'),
            Tab(text: 'WhatsApp (${(_summary['whatsapp'] as Map?)?['connected_instances'] ?? 0})'),
            Tab(text: 'Support (${(_summary['support'] as Map?)?['open_tickets'] ?? 0})'),
            Tab(text: 'Influencers (${(_summary['influencers'] as Map?)?['total_influencers'] ?? 0})'),
          ],
        ),
      ),
      body: Column(
        children: [
          const OfflineBanner(),
          Expanded(
            child: TabBarView(
              controller: _tabs,
              children: const [
                _EmailPortalTab(),
                _WhatsAppPortalTab(),
                _SupportPortalTab(),
                _InfluencerPortalTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _EmailPortalTab extends StatefulWidget {
  const _EmailPortalTab();

  @override
  State<_EmailPortalTab> createState() => _EmailPortalTabState();
}

class _EmailPortalTabState extends State<_EmailPortalTab> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _sent = [];
  List<Map<String, dynamic>> _templates = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        ApiClient.portalGet('/email/sent?limit=25'),
        ApiClient.portalGet('/email/templates?limit=30'),
      ]);
      if (!mounted) return;
      final sentMap = Map<String, dynamic>.from(results[0] as Map);
      final tplMap = Map<String, dynamic>.from(results[1] as Map);
      setState(() {
        _sent = ((sentMap['emails'] ?? sentMap['sent'] ?? const []) as List).cast<Map<String, dynamic>>();
        _templates = ((tplMap['templates'] ?? const []) as List).cast<Map<String, dynamic>>();
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          _loading = false;
        });
      }
    }
  }

  void _openComposeDialog({String? initialSubject, String? initialBody}) {
    final toCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final subjCtrl = TextEditingController(text: initialSubject ?? '');
    final bodyCtrl = TextEditingController(text: initialBody ?? '');
    bool sending = false;

    showDialog<void>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, setDlg) => AlertDialog(
          title: const Text('Send Branded Email'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: toCtrl, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Recipient Email')),
                const SizedBox(height: 8),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Recipient Name (optional)')),
                const SizedBox(height: 8),
                TextField(controller: subjCtrl, decoration: const InputDecoration(labelText: 'Subject')),
                const SizedBox(height: 8),
                TextField(controller: bodyCtrl, maxLines: 5, decoration: const InputDecoration(labelText: 'Message Content')),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
              onPressed: sending
                  ? null
                  : () async {
                      final to = toCtrl.text.trim();
                      final subj = subjCtrl.text.trim();
                      final msg = bodyCtrl.text.trim();
                      if (!to.contains('@') || subj.isEmpty || msg.isEmpty) return;
                      setDlg(() => sending = true);
                      try {
                        final html = '<div style="font-family:Georgia,serif;max-width:600px;margin:auto;padding:20px;border:1px solid #e5dfd3">'
                            '<h2 style="color:#1b1714">Shri Ram Clothings</h2>'
                            '<p>${msg.replaceAll('\n', '<br/>')}</p>'
                            '<hr/><small style="color:#777">Shri Ram Clothings · Official Communication</small></div>';
                        await ApiClient.portalPost('/email/send', {
                          'recipients': [
                            {'email': to, 'name': nameCtrl.text.trim()}
                          ],
                          'subject': subj,
                          'body_html': html,
                          'body_plain': msg,
                        });
                        if (c.mounted) Navigator.pop(c);
                        await _load();
                        if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Email sent cleanly!')));
                      } catch (e) {
                        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                      } finally {
                        if (c.mounted) setDlg(() => sending = false);
                      }
                    },
              child: Text(sending ? 'Sending...' : 'Send Email'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingStateView(message: 'Loading Email Portal...');
    if (_error != null) return ErrorStateView(error: _error!, onRetry: _load);
    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: BrandTheme.gold,
        foregroundColor: BrandTheme.bg,
        onPressed: () => _openComposeDialog(),
        icon: const Icon(Icons.send),
        label: const Text('Compose', style: TextStyle(fontWeight: FontWeight.w700)),
      ),
      body: RefreshIndicator(
        color: BrandTheme.gold,
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 84),
          children: [
            Text('TEMPLATES (${_templates.length})',
                style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
            const SizedBox(height: 6),
            if (_templates.isEmpty)
              const Text('No email templates found.', style: TextStyle(color: BrandTheme.textSecondary, fontSize: 13))
            else
              SizedBox(
                height: 86,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: _templates.length,
                  itemBuilder: (_, idx) {
                    final t = _templates[idx];
                    return InkWell(
                      onTap: () => _openComposeDialog(
                        initialSubject: '${t['subject'] ?? ''}',
                        initialBody: '${t['preview_text'] ?? t['name'] ?? ''}',
                      ),
                      child: Container(
                        width: 195,
                        margin: const EdgeInsets.only(right: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: BrandTheme.card,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: BrandTheme.border),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text('${t['name'] ?? 'Template'}', maxLines: 1, overflow: TextOverflow.ellipsis,
                                style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 13)),
                            const SizedBox(height: 3),
                            Text('${t['subject'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis,
                                style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 11.5)),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            const SizedBox(height: 16),
            Text('SENT EMAILS (${_sent.length})',
                style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
            const SizedBox(height: 6),
            for (final em in _sent)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: BrandTheme.card,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: BrandTheme.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${em['subject'] ?? '(No subject)'}',
                        style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600, fontSize: 13.5)),
                    const SizedBox(height: 3),
                    Text('To: ${em['recipient_email'] ?? '-'} · ${BrandTheme.statusLabel('${em['status'] ?? 'sent'}')}',
                        style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _WhatsAppPortalTab extends StatefulWidget {
  const _WhatsAppPortalTab();

  @override
  State<_WhatsAppPortalTab> createState() => _WhatsAppPortalTabState();
}

class _WhatsAppPortalTabState extends State<_WhatsAppPortalTab> {
  final _phoneCtrl = TextEditingController();
  final _msgCtrl = TextEditingController();
  bool _loading = true;
  bool _sending = false;
  String? _error;
  List<Map<String, dynamic>> _instances = [];
  List<Map<String, dynamic>> _conversations = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _phoneCtrl.dispose();
    _msgCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        ApiClient.portalGet('/whatsapp/instances'),
        ApiClient.portalGet('/whatsapp/conversations'),
      ]);
      if (!mounted) return;
      final instMap = Map<String, dynamic>.from(results[0] as Map);
      final convMap = Map<String, dynamic>.from(results[1] as Map);
      setState(() {
        _instances = ((instMap['instances'] ?? const []) as List).cast<Map<String, dynamic>>();
        _conversations = ((convMap['conversations'] ?? const []) as List).cast<Map<String, dynamic>>();
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          _loading = false;
        });
      }
    }
  }

  Future<void> _sendMessage() async {
    final phone = _phoneCtrl.text.trim();
    final msg = _msgCtrl.text.trim();
    if (phone.length < 10 || msg.isEmpty) return;
    setState(() => _sending = true);
    try {
      await ApiClient.portalPost('/whatsapp/send', {'phone': phone, 'message': msg});
      _msgCtrl.clear();
      await _load();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('WhatsApp message sent!')));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingStateView(message: 'Loading WhatsApp Portal...');
    if (_error != null) return ErrorStateView(error: _error!, onRetry: _load);
    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 24),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: BrandTheme.card,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: BrandTheme.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('QUICK WHATSAPP MESSAGE',
                    style: TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
                const SizedBox(height: 8),
                TextField(controller: _phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone Number (with or without 91)')),
                const SizedBox(height: 8),
                TextField(controller: _msgCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Message')),
                const SizedBox(height: 10),
                FilledButton.icon(
                  style: FilledButton.styleFrom(backgroundColor: BrandTheme.emerald, foregroundColor: Colors.white),
                  onPressed: _sending ? null : _sendMessage,
                  icon: const Icon(Icons.chat),
                  label: Text(_sending ? 'Sending...' : 'Send via Connected WhatsApp'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Text('WHATSAPP INSTANCES (${_instances.length})',
              style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
          const SizedBox(height: 6),
          for (final inst in _instances)
            ListTile(
              tileColor: BrandTheme.card,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              title: Text('${inst['instance_name'] ?? 'Default'}', style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text('${inst['phone_number'] ?? 'No number linked'}', style: const TextStyle(fontSize: 12, color: BrandTheme.textSecondary)),
              trailing: StatusPill(
                label: BrandTheme.statusLabel('${inst['status'] ?? 'disconnected'}'),
                color: inst['status'] == 'connected' ? BrandTheme.emerald : BrandTheme.crimson,
              ),
            ),
          const SizedBox(height: 14),
          Text('RECENT CONVERSATIONS (${_conversations.length})',
              style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
          const SizedBox(height: 6),
          for (final c in _conversations.take(20))
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: BrandTheme.border),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${c['contact_name'] ?? c['phone'] ?? 'Customer'}',
                            style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w600)),
                        Text('${c['last_message'] ?? ''}',
                            maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.reply, color: BrandTheme.gold),
                    onPressed: () {
                      _phoneCtrl.text = '${c['phone'] ?? ''}';
                    },
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _SupportPortalTab extends StatefulWidget {
  const _SupportPortalTab();

  @override
  State<_SupportPortalTab> createState() => _SupportPortalTabState();
}

class _SupportPortalTabState extends State<_SupportPortalTab> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _tickets = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.portalGet('/support/tickets?limit=30') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _tickets = ((res['tickets'] ?? const []) as List).cast<Map<String, dynamic>>();
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          _loading = false;
        });
      }
    }
  }

  void _openTicketReply(Map<String, dynamic> t) {
    final replyCtrl = TextEditingController();
    bool sending = false;
    showDialog<void>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, setDlg) => AlertDialog(
          title: Text('${t['ticket_number']} · ${t['name']}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${t['subject']}', style: const TextStyle(fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text('${t['description']}', style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5)),
              const SizedBox(height: 12),
              TextField(controller: replyCtrl, maxLines: 4, decoration: const InputDecoration(labelText: 'Reply to Customer (auto-emails)')),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: const Text('Close')),
            TextButton(
              onPressed: sending
                  ? null
                  : () async {
                      await ApiClient.portalPut('/support/tickets/${t['id']}', {'status': 'resolved'});
                      if (c.mounted) Navigator.pop(c);
                      _load();
                    },
              child: const Text('Resolve', style: TextStyle(color: BrandTheme.emerald)),
            ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: BrandTheme.gold, foregroundColor: BrandTheme.bg),
              onPressed: sending
                  ? null
                  : () async {
                      if (replyCtrl.text.trim().isEmpty) return;
                      setDlg(() => sending = true);
                      try {
                        await ApiClient.portalPost('/support/tickets/${t['id']}/reply', {
                          'body': replyCtrl.text.trim(),
                          'send_email': true,
                        });
                        if (c.mounted) Navigator.pop(c);
                        _load();
                      } catch (e) {
                        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                      } finally {
                        if (c.mounted) setDlg(() => sending = false);
                      }
                    },
              child: const Text('Send Reply'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingStateView(message: 'Loading Support Portal...');
    if (_error != null) return ErrorStateView(error: _error!, onRetry: _load);
    if (_tickets.isEmpty) {
      return const EmptyStateView(icon: Icons.support_agent, title: 'No Support Tickets', subtitle: 'Customer support queue is clear.');
    }
    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.all(14),
        itemCount: _tickets.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          final t = _tickets[idx];
          return InkWell(
            onTap: () => _openTicketReply(t),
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
                        child: Text('${t['ticket_number']} · ${t['subject']}',
                            maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700)),
                      ),
                      StatusPill(label: BrandTheme.statusLabel('${t['status']}'), color: BrandTheme.statusColor('${t['status']}')),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text('${t['name']} (${t['email']}) · Priority: ${BrandTheme.statusLabel('${t['priority']}')}',
                      style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12)),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _InfluencerPortalTab extends StatefulWidget {
  const _InfluencerPortalTab();

  @override
  State<_InfluencerPortalTab> createState() => _InfluencerPortalTabState();
}

class _InfluencerPortalTabState extends State<_InfluencerPortalTab> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _influencers = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.portalGet('/influencer/admin/influencers') as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _influencers = ((res['influencers'] ?? res['data'] ?? const []) as List).cast<Map<String, dynamic>>();
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingStateView(message: 'Loading Influencer Portal...');
    if (_error != null) return ErrorStateView(error: _error!, onRetry: _load);
    if (_influencers.isEmpty) {
      return const EmptyStateView(icon: Icons.campaign_outlined, title: 'No Influencers', subtitle: 'Add influencers from the main admin portal.');
    }
    return RefreshIndicator(
      color: BrandTheme.gold,
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.all(14),
        itemCount: _influencers.length,
        separatorBuilder: (_, __) => const SizedBox(height: 8),
        itemBuilder: (_, idx) {
          final inf = _influencers[idx];
          final refUrl = '${inf['tracking_url'] ?? inf['referral_link'] ?? 'https://shriramclothings.in/?ref=${inf['referral_code'] ?? ''}'}';
          return Container(
            padding: const EdgeInsets.all(13),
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
                      Text('${inf['name'] ?? 'Partner'} · Code: ${inf['referral_code'] ?? inf['coupon_code'] ?? '-'}',
                          style: const TextStyle(color: BrandTheme.textPrimary, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 3),
                      Text(
                        'Orders: ${inf['total_orders'] ?? 0} · Commission: ${BrandTheme.formatInr(inf['total_commission'] as num?)}',
                        style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 12),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.copy, color: BrandTheme.gold),
                  tooltip: 'Copy Referral Link',
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: refUrl));
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Copied: $refUrl')));
                  },
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
