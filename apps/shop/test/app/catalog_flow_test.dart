import 'package:erp71_shop/features/shop/shop_widgets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/app_harness.dart';
import '../support/fake_backend.dart';

List<Map<String, Object?>> _catalog() => [
  khProductJson(),
  khProductJson(
    id: 'prod-oxi',
    name: 'Pulse Oximeter',
    sellingPrice: 890,
    groupName: 'Diagnostic',
    priceVaries: true,
    variants: [
      {
        'id': 'prod-oxi-s',
        'name': 'Pulse Oximeter S',
        'label': 'Small',
        'selling_price': 890,
        'stock_quantity': 3,
      },
      {
        'id': 'prod-oxi-l',
        'name': 'Pulse Oximeter L',
        'label': 'Large',
        'selling_price': 990,
        'stock_quantity': 2,
      },
    ],
  ),
  khProductJson(
    id: 'prod-wrist',
    name: 'Wrist Support',
    sellingPrice: 320,
    compareAtPrice: 400,
    groupName: 'Orthopaedic',
  ),
  khProductJson(
    id: 'prod-stocking',
    name: 'Compression Stocking',
    sellingPrice: 780,
    stock: 0,
    groupName: 'Compression',
  ),
];

FakeBackend _backend() {
  return shopBackend()
    ..on('GET', '/shopper/me/shops', (_) => [])
    ..on('GET', '/shopper/directory', (_) => [])
    ..on('POST', '/shopper/shops/:slug/enter', (_) => khEnterJson())
    ..on('GET', '/storefront/:slug', (_) => khCatalogJson(products: _catalog()))
    ..on('GET', '/storefront/:slug/customer/me', (_) => khCustomerMeJson());
}

Future<void> _enterKh(WidgetTester tester) async {
  await tester.enterText(find.byType(TextField), 'kh');
  await tester.testTextInput.receiveAction(TextInputAction.done);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('catalog is a two-column photo grid with category chips', (
    tester,
  ) async {
    await pumpApp(tester, backend: _backend());
    await signInWithGoogle(tester);
    await _enterKh(tester);

    expect(find.byType(GridView), findsOneWidget);
    expect(find.text('All'), findsOneWidget);
    expect(find.text('Orthopaedic'), findsWidgets);
    expect(find.text('Diagnostic'), findsWidgets);
    expect(find.text('Compression'), findsWidgets);
    expect(find.text('Knee Brace'), findsOneWidget);
    expect(find.text('Pulse Oximeter'), findsOneWidget);
    expect(find.text('Wrist Support'), findsOneWidget);
    expect(find.text('Compression Stocking'), findsOneWidget);
    expect(find.text('Sale'), findsOneWidget);
    expect(find.text('Out of stock'), findsOneWidget);
    expect(find.text('Options'), findsOneWidget);
    expect(find.byType(ProductPhoto), findsNWidgets(4));
  });

  testWidgets('category chip and search narrow the grid', (tester) async {
    await pumpApp(tester, backend: _backend());
    await signInWithGoogle(tester);
    await _enterKh(tester);

    await tester.tap(find.widgetWithText(FilterChip, 'Diagnostic'));
    await tester.pumpAndSettle();
    expect(find.text('Pulse Oximeter'), findsOneWidget);
    expect(find.text('Knee Brace'), findsNothing);

    await tester.tap(find.widgetWithText(FilterChip, 'All'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'wrist');
    await tester.pumpAndSettle();
    expect(find.text('Wrist Support'), findsOneWidget);
    expect(find.text('Knee Brace'), findsNothing);
    expect(find.text('Pulse Oximeter'), findsNothing);
  });

  testWidgets('plus adds one, then the tile stepper changes quantity', (
    tester,
  ) async {
    await pumpApp(tester, backend: _backend());
    await signInWithGoogle(tester);
    await _enterKh(tester);

    await tester.tap(find.byTooltip('Add to cart').first);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Increase quantity'), findsOneWidget);

    await tester.tap(find.byTooltip('Increase quantity'));
    await tester.pumpAndSettle();
    expect(find.text('2'), findsWidgets);

    await tester.tap(find.byTooltip('Decrease quantity'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Decrease quantity'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Add to cart'), findsWidgets);
  });

  testWidgets('family tile opens the options sheet', (tester) async {
    await pumpApp(tester, backend: _backend());
    await signInWithGoogle(tester);
    await _enterKh(tester);

    await tester.tap(find.text('Options'));
    await tester.pumpAndSettle();
    expect(find.text('Choose options'), findsOneWidget);
    expect(find.text('Small'), findsOneWidget);
    expect(find.text('Large'), findsOneWidget);
  });

  testWidgets('out of stock tiles have no add control', (tester) async {
    await pumpApp(tester, backend: _backend());
    await signInWithGoogle(tester);
    await _enterKh(tester);

    expect(find.byTooltip('Add to cart'), findsNWidgets(2));
  });
}
