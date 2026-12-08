import 'package:erp71_shop/core/shop_code.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('parseShopCode trims, lowercases, and extracts /store/ slugs', () {
    expect(parseShopCode('KH'), 'kh');
    expect(parseShopCode('  kh  '), 'kh');
    expect(parseShopCode('https://app.erp71.com/store/kh'), 'kh');
    expect(parseShopCode('https://app.erp71.com/store/kh/'), 'kh');
    expect(parseShopCode('/store/kh'), 'kh');
  });
}
