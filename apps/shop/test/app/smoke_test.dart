import 'package:erp71_shop/app/app.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('app title is ERP71 Shop', (tester) async {
    await tester.pumpWidget(const ShopApp());
    expect(find.text('ERP71 Shop'), findsWidgets);
  });
}
