import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

class CartLine {
  const CartLine({required this.productId, required this.quantity});

  factory CartLine.fromJson(Map<String, dynamic> json) => CartLine(
    productId: json['productId'] as String,
    quantity: (json['quantity'] as num).toInt(),
  );

  final String productId;
  final int quantity;

  Map<String, dynamic> toJson() => {
    'productId': productId,
    'quantity': quantity,
  };
}

/// Device-local cart, keyed by storefront slug. `{ productId, quantity }[]`.
class CartStore {
  CartStore({Future<SharedPreferences> Function()? prefs})
    : _prefs = prefs ?? SharedPreferences.getInstance;

  final Future<SharedPreferences> Function() _prefs;

  String _key(String slug) => 'cart_$slug';

  Future<List<CartLine>> load(String slug) async {
    final raw = (await _prefs()).getString(_key(slug));
    if (raw == null || raw.isEmpty) return const [];
    final decoded = jsonDecode(raw);
    if (decoded is! List) return const [];
    return [
      for (final row in decoded)
        if (row is Map<String, dynamic>) CartLine.fromJson(row),
    ];
  }

  Future<void> save(String slug, List<CartLine> lines) async {
    await (await _prefs()).setString(
      _key(slug),
      jsonEncode([for (final line in lines) line.toJson()]),
    );
  }

  Future<List<CartLine>> add(
    String slug,
    String productId, {
    int quantity = 1,
  }) async {
    return setQuantity(
      slug,
      productId,
      _qty(await load(slug), productId) + quantity,
    );
  }

  Future<List<CartLine>> setQuantity(
    String slug,
    String productId,
    int quantity,
  ) async {
    final lines = [
      for (final line in await load(slug))
        if (line.productId != productId) line,
    ];
    if (quantity > 0) {
      lines.add(CartLine(productId: productId, quantity: quantity));
    }
    await save(slug, lines);
    return lines;
  }

  Future<List<CartLine>> clear(String slug) async {
    await (await _prefs()).remove(_key(slug));
    return const [];
  }

  int _qty(List<CartLine> lines, String productId) =>
      quantityInCart(lines, productId);
}

int quantityInCart(List<CartLine> lines, String productId) {
  for (final line in lines) {
    if (line.productId == productId) return line.quantity;
  }
  return 0;
}

class CartController extends Notifier<List<CartLine>> {
  @override
  List<CartLine> build() => const [];

  String? _slug;

  Future<void> attach(String slug) async {
    _slug = slug;
    state = await ref.read(cartStoreProvider).load(slug);
  }

  Future<void> add(String productId, {int quantity = 1}) async {
    final slug = _requireSlug();
    state = await ref
        .read(cartStoreProvider)
        .add(slug, productId, quantity: quantity);
  }

  Future<void> setQuantity(String productId, int quantity) async {
    final slug = _requireSlug();
    state = await ref
        .read(cartStoreProvider)
        .setQuantity(slug, productId, quantity);
  }

  Future<void> clear() async {
    final slug = _slug;
    if (slug == null) {
      state = const [];
      return;
    }
    state = await ref.read(cartStoreProvider).clear(slug);
  }

  String _requireSlug() {
    final slug = _slug;
    if (slug == null || slug.isEmpty) {
      throw StateError('No shop is open');
    }
    return slug;
  }
}

final cartStoreProvider = Provider<CartStore>((ref) => CartStore());

final cartControllerProvider = NotifierProvider<CartController, List<CartLine>>(
  CartController.new,
);
