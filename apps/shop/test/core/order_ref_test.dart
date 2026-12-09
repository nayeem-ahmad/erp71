import 'package:erp71_shop/core/format/order_ref.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('storefrontOrderRef is the last eight characters, upper-cased', () {
    expect(storefrontOrderRef('clx1abc2def3ghi4jk5lmno6p'), 'K5LMNO6P');
    expect(storefrontOrderRef('abc'), 'ABC');
  });
}
