import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../theme/brand_theme.dart';

class BrandMonogram extends StatelessWidget {
  final double size;
  const BrandMonogram({super.key, this.size = 34});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      padding: EdgeInsets.all(size * 0.08),
      decoration: BoxDecoration(
        color: BrandTheme.card,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: BrandTheme.borderStrong),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(7),
        child: Image.asset(
          'assets/logo-icon.png',
          fit: BoxFit.contain,
          errorBuilder: (_, __, ___) => Center(
            child: Text(
              'SR',
              style: TextStyle(
                color: BrandTheme.gold,
                fontSize: size * 0.44,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.6,
                fontFamily: 'Georgia',
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class BrandWordmark extends StatelessWidget {
  final double height;
  const BrandWordmark({super.key, this.height = 46});

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      'assets/logo-light.png',
      height: height,
      fit: BoxFit.contain,
      errorBuilder: (_, __, ___) => const BrandMonogram(size: 46),
    );
  }
}

class StatusPill extends StatelessWidget {
  final String label;
  final Color color;

  const StatusPill({super.key, required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.45)),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color == BrandTheme.emerald ? const Color(0xFF5BD775) : color,
          fontSize: 11,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class OfflineBanner extends StatelessWidget {
  final VoidCallback? onRetry;
  const OfflineBanner({super.key, this.onRetry});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: ApiClient.isOffline,
      builder: (_, offline, __) {
        if (!offline) return const SizedBox.shrink();
        return Container(
          margin: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: BrandTheme.crimsonSoft,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: BrandTheme.crimson.withValues(alpha: 0.6)),
          ),
          child: Row(
            children: [
              const Icon(Icons.wifi_off, color: BrandTheme.crimson, size: 18),
              const SizedBox(width: 10),
              const Expanded(
                child: Text(
                  'Offline mode — waiting for internet connection.',
                  style: TextStyle(color: BrandTheme.textPrimary, fontSize: 12.5),
                ),
              ),
              if (onRetry != null)
                TextButton(
                  onPressed: onRetry,
                  child: const Text('Retry', style: TextStyle(color: BrandTheme.gold)),
                ),
            ],
          ),
        );
      },
    );
  }
}

class LoadingStateView extends StatelessWidget {
  final String message;
  const LoadingStateView({super.key, this.message = 'Loading store data...'});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(
            width: 34,
            height: 34,
            child: CircularProgressIndicator(color: BrandTheme.gold, strokeWidth: 2.8),
          ),
          const SizedBox(height: 14),
          Text(message, style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
        ],
      ),
    );
  }
}

class EmptyStateView extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Widget? action;

  const EmptyStateView({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    this.action,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: BrandTheme.card,
                shape: BoxShape.circle,
                border: Border.all(color: BrandTheme.border),
              ),
              child: Icon(icon, size: 34, color: BrandTheme.gold),
            ),
            const SizedBox(height: 14),
            Text(title,
                textAlign: TextAlign.center,
                style: const TextStyle(
                    color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Text(subtitle,
                textAlign: TextAlign.center,
                style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
            if (action != null) ...[const SizedBox(height: 16), action!],
          ],
        ),
      ),
    );
  }
}

class ErrorStateView extends StatelessWidget {
  final String error;
  final VoidCallback onRetry;

  const ErrorStateView({super.key, required this.error, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    final offline = error.toLowerCase().contains('internet') || error.toLowerCase().contains('offline');
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: BrandTheme.crimsonSoft,
                shape: BoxShape.circle,
                border: Border.all(color: BrandTheme.crimson.withValues(alpha: 0.5)),
              ),
              child: Icon(offline ? Icons.wifi_off : Icons.error_outline,
                  size: 32, color: BrandTheme.crimson),
            ),
            const SizedBox(height: 14),
            Text(offline ? 'You Appear Offline' : 'Could Not Load Data',
                style: const TextStyle(
                    color: BrandTheme.textPrimary, fontSize: 16, fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Text(error,
                textAlign: TextAlign.center,
                style: const TextStyle(color: BrandTheme.textSecondary, fontSize: 13)),
            const SizedBox(height: 18),
            FilledButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Try Again'),
            ),
          ],
        ),
      ),
    );
  }
}

class AccessDeniedView extends StatelessWidget {
  final String feature;
  const AccessDeniedView({super.key, required this.feature});

  @override
  Widget build(BuildContext context) {
    return EmptyStateView(
      icon: Icons.lock_outline,
      title: 'Restricted Access',
      subtitle: 'Your staff account does not have permission to view $feature. Contact the store owner if needed.',
    );
  }
}
