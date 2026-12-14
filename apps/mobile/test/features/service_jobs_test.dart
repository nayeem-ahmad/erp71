import 'package:erp71_mobile/core/api/api_client.dart';
import 'package:erp71_mobile/core/auth/token_store.dart';
import 'package:erp71_mobile/features/service/data/service_repository.dart';
import 'package:erp71_mobile/features/service/job_photo.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';

import '../support/app_harness.dart';
import '../support/fake_backend.dart';
import '../support/fixtures.dart';

void main() {
  group('ServiceRepository', () {
    late FakeBackend backend;
    late ServiceRepository repo;

    setUp(() async {
      backend = FakeBackend();
      final tokens = TokenStore(InMemoryKeyValueStore());
      await tokens.saveTokens(
        SessionTokens(
          accessToken: 'access',
          refreshToken: 'refresh',
          accessTokenExpiresAt: DateTime.now().add(const Duration(hours: 1)),
        ),
      );
      await tokens.saveContext(tenantId: 'tenant-1', storeId: 'store-1');
      repo = ServiceRepository(
        ApiClient(baseUrl: apiBase, tokens: tokens, httpClient: backend.client),
      );
    });

    test('lists assigned jobs with mine=1', () async {
      backend.on(
        'GET',
        '/service/work-orders',
        (_) => page([workOrderJson()], pages: 1, total: 1),
      );

      final result = await repo.jobs();

      expect(result.items.single.number, 'WO-00001');
      expect(result.items.single.status, 'ASSIGNED');
      expect(
        backend.sent('GET', '/service/work-orders').single.url.queryParameters,
        {'mine': '1', 'page': '1', 'limit': '20'},
      );
    });
  });

  group('job photos', () {
    test('always request the camera', () {
      expect(jobPhotoImageSource, ImageSource.camera);
    });

    testWidgets('the camera button does not open the gallery', (tester) async {
      var opened = 0;
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            jobPhotoPickerProvider.overrideWithValue(() async {
              opened++;
              return null;
            }),
          ],
          child: const MaterialApp(
            home: Scaffold(body: JobPhotoButton(label: 'Diagnosis')),
          ),
        ),
      );

      expect(find.text('Choose from gallery'), findsNothing);
      await tester.tap(find.text('Diagnosis'));
      await tester.pumpAndSettle();
      expect(opened, 1);
      expect(find.text('Choose from gallery'), findsNothing);
    });
  });

  testWidgets('a technician without the CRM lands on Jobs', (tester) async {
    final backend = crmBackend()
      ..on(
        'POST',
        '/auth/google',
        (_) => authResponse(tenants: [technicianWorkspaceJson()]),
      )
      ..on('GET', '/service/work-orders', (_) => page([workOrderJson()]));
    await pumpApp(tester, backend: backend);
    await signInWithGoogle(tester);

    expect(find.text('CRM is not available here'), findsNothing);
    expect(find.text('Jobs'), findsWidgets);
    expect(find.text('WO-00001'), findsOneWidget);
    expect(find.text('Rahim Uddin'), findsOneWidget);
    expect(
      backend
          .sent('GET', '/service/work-orders')
          .single
          .url
          .queryParameters['mine'],
      '1',
    );
  });
}
