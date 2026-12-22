import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../services/notification_service.dart';
import '../theme/brand_theme.dart';
import '../widgets/state_views.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _serverCtrl = TextEditingController(text: ApiClient.serverUrl);
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _obscure = true;
  bool _loading = false;
  bool _showServerField = false;
  String? _error;

  @override
  void dispose() {
    _serverCtrl.dispose();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      await ApiClient.login(
        server: _serverCtrl.text,
        email: _emailCtrl.text,
        password: _passCtrl.text,
      );
      await NotificationService.ensureFirebaseRegistered();
      NotificationService.startPollingLoop();
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BrandTheme.bg,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const BrandMonogram(size: 54),
                        const SizedBox(width: 14),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: const [
                            Text(
                              'Shri Ram\nClothings',
                              style: TextStyle(
                                color: BrandTheme.textPrimary,
                                fontSize: 22,
                                height: 1.1,
                                fontWeight: FontWeight.w700,
                                fontFamily: 'Georgia',
                              ),
                            ),
                            SizedBox(height: 3),
                            Text(
                              'ADMIN & OPERATIONS',
                              style: TextStyle(
                                color: BrandTheme.goldMuted,
                                fontSize: 10.5,
                                letterSpacing: 2.2,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 30),
                    Container(
                      padding: const EdgeInsets.all(22),
                      decoration: BoxDecoration(
                        color: BrandTheme.card,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: BrandTheme.borderStrong),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Staff & Owner Sign In',
                            style: TextStyle(
                              color: BrandTheme.textPrimary,
                              fontSize: 19,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Sign in with your Shri Ram Clothings admin or staff account.',
                            style: TextStyle(color: BrandTheme.textSecondary, fontSize: 12.5),
                          ),
                          const SizedBox(height: 20),
                          if (_error != null) ...[
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: BrandTheme.crimsonSoft,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: BrandTheme.crimson.withValues(alpha: 0.5)),
                              ),
                              child: Row(
                                children: [
                                  const Icon(Icons.error_outline, color: BrandTheme.crimson, size: 18),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(_error!,
                                        style: const TextStyle(color: BrandTheme.textPrimary, fontSize: 12.5)),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],
                          TextFormField(
                            controller: _emailCtrl,
                            keyboardType: TextInputType.emailAddress,
                            autofillHints: const [AutofillHints.email],
                            decoration: const InputDecoration(
                              labelText: 'Email Address',
                              prefixIcon: Icon(Icons.mail_outline, color: BrandTheme.goldMuted),
                            ),
                            validator: (v) {
                              if (v == null || !v.contains('@')) return 'Enter a valid email address';
                              return null;
                            },
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _passCtrl,
                            obscureText: _obscure,
                            autofillHints: const [AutofillHints.password],
                            decoration: InputDecoration(
                              labelText: 'Password',
                              prefixIcon: const Icon(Icons.lock_outline, color: BrandTheme.goldMuted),
                              suffixIcon: IconButton(
                                icon: Icon(
                                  _obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                                  color: BrandTheme.textSecondary,
                                ),
                                onPressed: () => setState(() => _obscure = !_obscure),
                              ),
                            ),
                            validator: (v) => (v == null || v.isEmpty) ? 'Enter your password' : null,
                            onFieldSubmitted: (_) => _submit(),
                          ),
                          const SizedBox(height: 10),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton.icon(
                              onPressed: () => setState(() => _showServerField = !_showServerField),
                              icon: const Icon(Icons.dns_outlined, size: 16, color: BrandTheme.goldMuted),
                              label: Text(
                                _showServerField ? 'Hide Server URL' : 'Server Settings',
                                style: const TextStyle(color: BrandTheme.goldMuted, fontSize: 12),
                              ),
                            ),
                          ),
                          if (_showServerField) ...[
                            TextFormField(
                              controller: _serverCtrl,
                              keyboardType: TextInputType.url,
                              decoration: const InputDecoration(
                                labelText: 'HTTPS Backend Address',
                                hintText: 'https://shri-ram-clothing-2-0-1.onrender.com',
                                prefixIcon: Icon(Icons.https, color: BrandTheme.goldMuted),
                              ),
                              validator: (v) {
                                final s = ApiClient.normalizeBaseUrl(v ?? '');
                                if (!s.startsWith('https://')) return 'Address must start with https://';
                                return null;
                              },
                            ),
                            const SizedBox(height: 14),
                          ],
                          const SizedBox(height: 6),
                          SizedBox(
                            height: 48,
                            child: FilledButton(
                              onPressed: _loading ? null : _submit,
                              style: FilledButton.styleFrom(
                                backgroundColor: BrandTheme.gold,
                                foregroundColor: BrandTheme.bg,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                              child: _loading
                                  ? const SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(strokeWidth: 2.2, color: BrandTheme.bg),
                                    )
                                  : const Text('Sign In Securely',
                                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'Protected by encrypted HTTPS + Role-Based Access Control',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: BrandTheme.textSecondary, fontSize: 11),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
