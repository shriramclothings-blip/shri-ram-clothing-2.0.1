import 'package:flutter/material.dart';

class BrandTheme {
  static const bg = Color(0xFF0E0D0C);
  static const bgElevated = Color(0xFF161311);
  static const card = Color(0xFF1D1916);
  static const cardSoft = Color(0xFF241F1B);
  static const border = Color(0xFF3A3127);
  static const borderStrong = Color(0xFF5A4A37);

  static const gold = Color(0xFFE2C7A2);
  static const goldMuted = Color(0xFFC2A06E);
  static const creamPill = Color(0xFFF1E4D1);
  static const textPrimary = Color(0xFFF7F2EA);
  static const textSecondary = Color(0xFFACA296);
  static const textMuted = Color(0xFF7D7469);

  static const emerald = Color(0xFF2EA043);
  static const emeraldSoft = Color(0x222EA043);
  static const amber = Color(0xFFD6943A);
  static const amberSoft = Color(0x24D6943A);
  static const crimson = Color(0xFFDF5555);
  static const crimsonSoft = Color(0x24DF5555);

  static ThemeData buildTheme() {
    final base = ThemeData.dark(useMaterial3: true);
    return base.copyWith(
      scaffoldBackgroundColor: bg,
      colorScheme: const ColorScheme.dark(
        primary: gold,
        onPrimary: Color(0xFF14110E),
        secondary: goldMuted,
        surface: card,
        onSurface: textPrimary,
        error: crimson,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: bg,
        foregroundColor: textPrimary,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
      ),
      cardTheme: CardThemeData(
        color: card,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: border),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: bgElevated,
        labelStyle: const TextStyle(color: textSecondary),
        hintStyle: const TextStyle(color: textSecondary),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: gold),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: cardSoft,
        contentTextStyle: const TextStyle(color: textPrimary),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: borderStrong),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: card,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: borderStrong),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: card,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
      ),
    );
  }

  static String formatInr(num? value, {bool compact = false}) {
    final v = (value ?? 0).toDouble();
    if (compact) {
      if (v >= 10000000) return '₹${(v / 10000000).toStringAsFixed(2)}Cr';
      if (v >= 100000) return '₹${(v / 100000).toStringAsFixed(1)}L';
      if (v >= 10000) return '₹${(v / 1000).toStringAsFixed(1)}K';
    }
    final neg = v < 0;
    final absInt = v.abs().round().toString();
    if (absInt.length <= 3) return '${neg ? '-' : ''}₹$absInt';
    final last3 = absInt.substring(absInt.length - 3);
    final rest = absInt.substring(0, absInt.length - 3);
    final reg = RegExp(r'\B(?=(\d{2})+(?!\d))');
    final formatted = '${rest.replaceAll(reg, ',')},$last3';
    return '${neg ? '-' : ''}₹$formatted';
  }

  static String roleLabel(String? rawRole) {
    return switch ((rawRole ?? '').toLowerCase()) {
      'super_admin' => 'Super Admin',
      'admin' => 'Admin',
      'business_owner' => 'Owner',
      'store_admin' => 'Store Admin',
      'store_manager' => 'Store Manager',
      'warehouse_manager' => 'Warehouse Manager',
      'shipment_manager' => 'Shipment Manager',
      'returns_staff' => 'Returns Staff',
      'accountant' => 'Accountant',
      'cashier' => 'Cashier',
      _ => 'Staff',
    };
  }

  static Color statusColor(String? status) {
    return switch ((status ?? '').toLowerCase()) {
      'delivered' || 'paid' || 'completed' || 'genuine' || 'approved' || 'active' => emerald,
      'shipped' || 'confirmed' => const Color(0xFF4CA871),
      'processing' || 'pending' || 'partial' => amber,
      'cancelled' || 'refunded' || 'failed' || 'void' || 'blocked' || 'not_found' => crimson,
      _ => textSecondary,
    };
  }

  static String statusLabel(String? status) {
    final s = (status ?? '').trim();
    if (s.isEmpty) return 'Unknown';
    return s.split('_').map((w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}').join(' ');
  }

  static String formatDateTime(String? iso) {
    if (iso == null || iso.trim().isEmpty) return '-';
    final dt = DateTime.tryParse(iso.trim())?.toLocal();
    if (dt == null) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final hh = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    final mm = dt.minute.toString().padLeft(2, '0');
    final ap = dt.hour >= 12 ? 'PM' : 'AM';
    return '${dt.day} ${months[dt.month - 1]} ${dt.year} · $hh:$mm $ap';
  }
}
