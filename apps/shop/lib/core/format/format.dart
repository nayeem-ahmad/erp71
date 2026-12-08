import 'package:intl/intl.dart';

final NumberFormat _money = NumberFormat('#,##0.00', 'en_US');

/// Money in taka, always through here — never a literal currency sign.
String formatBDT(num? amount) => '৳ ${_money.format(amount ?? 0)}';
