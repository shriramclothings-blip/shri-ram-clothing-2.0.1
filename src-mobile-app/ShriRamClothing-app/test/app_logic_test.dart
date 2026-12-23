import 'package:flutter_test/flutter_test.dart';
import 'package:shri_ram_clothing/services/api_client.dart';
import 'package:shri_ram_clothing/services/update_service.dart';
import 'package:shri_ram_clothing/theme/brand_theme.dart';

void main() {
  test('URL normalization removes trailing slashes and api suffix', () {
    expect(
      ApiClient.normalizeBaseUrl('https://shri-ram-clothing-2-0-1.onrender.com///'),
      'https://shri-ram-clothing-2-0-1.onrender.com',
    );
    expect(
      ApiClient.normalizeBaseUrl('https://example.com/api/mobile/'),
      'https://example.com',
    );
  });

  test('Portal URI builder resolves backend portal paths cleanly', () {
    expect(
      ApiClient.buildPortalUri('/shipping/dashboard').toString(),
      'https://shri-ram-clothing-2-0-1.onrender.com/api/shipping/dashboard',
    );
  });

  test('Release model parses auto-update JSON payload correctly', () {
    final rel = AppReleaseInfo.fromJson({
      'versionName': '1.0.10',
      'versionCode': 10,
      'releaseNumber': 'SRC-MOB-10',
      'tag': 'mobile-v1.0.10',
      'apkUrl': 'https://github.com/test/app.apk',
      'sha256': 'abc123',
      'fileSizeBytes': 123456,
    });
    expect(rel.versionCode, 10);
    expect(rel.releaseNumber, 'SRC-MOB-10');
  });

  test('INR currency formatting handles Indian grouping and compact L/K format', () {
    expect(BrandTheme.formatInr(425680), '₹4,25,680');
    expect(BrandTheme.formatInr(2480000, compact: true), '₹24.8L');
  });

  test('Role and status labels format into clean human-readable labels', () {
    expect(BrandTheme.roleLabel('super_admin'), 'Super Admin');
    expect(BrandTheme.statusLabel('out_of_stock'), 'Out Of Stock');
  });
}
