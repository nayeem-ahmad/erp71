import 'package:flutter_test/flutter_test.dart';

import '../support/app_harness.dart';

void main() {
  testWidgets('app title is ERP71 Shop', (tester) async {
    await pumpApp(tester, backend: shopBackend());
    expect(find.text('ERP71 Shop'), findsWidgets);
  });
}
