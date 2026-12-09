import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/format/format.dart';
import '../../core/providers.dart';
import '../../ui/widgets.dart';
import 'cart_store.dart';
import 'shop_repository.dart';
import 'shop_widgets.dart';

class ProductScreen extends ConsumerStatefulWidget {
  const ProductScreen({super.key, required this.slug, required this.productId});

  final String slug;
  final String productId;

  @override
  ConsumerState<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends ConsumerState<ProductScreen> {
  StorefrontProduct? _product;
  String? _selectedId;
  int _qty = 1;
  bool _loading = true;
  Object? _error;

  StorefrontShop? get _shop =>
      ref.read(shopRepositoryProvider).lastCatalog?.slug == widget.slug
      ? ref.read(shopRepositoryProvider).lastCatalog
      : null;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref.read(cartControllerProvider.notifier).attach(widget.slug);
      final product = await ref
          .read(shopRepositoryProvider)
          .product(widget.slug, widget.productId);
      if (!mounted) return;
      setState(() {
        _product = product;
        _selectedId = product.id;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error;
        _loading = false;
      });
    }
  }

  CatalogVariant? get _selected {
    final product = _product;
    if (product == null) return null;
    for (final variant in product.variants) {
      if (variant.id == _selectedId) return variant;
    }
    return null;
  }

  int? get _maxQty {
    final shop = _shop;
    final id = _selected?.id ?? _product?.id;
    if (shop == null || id == null) return null;
    return shop.findProduct(id)?.stockQuantity;
  }

  Future<void> _add() async {
    final product = _product;
    if (product == null) return;
    final id = _selected?.id ?? product.id;
    await ref.read(cartControllerProvider.notifier).add(id, quantity: _qty);
  }

  @override
  Widget build(BuildContext context) {
    final product = _product;
    final selected = _selected;
    final inStock = selected?.inStock ?? product?.inStock ?? false;
    final price = selected?.sellingPrice ?? product?.price ?? 0;
    final shop = _shop;

    return Scaffold(
      appBar: shopAppBar(
        context: context,
        ref: ref,
        title: product?.familyName ?? product?.name ?? 'Product',
        brandName: shop?.name ?? widget.slug,
        colorHex: shop?.brandPrimaryColor,
        logoUrl: shop?.logo,
      ),
      body: _loading
          ? const LoadingView()
          : _error != null
          ? ErrorView(message: describeError(_error), onRetry: _load)
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ProductPhoto(url: product?.imageUrl, size: 120),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            product?.name ?? '',
                            style: Theme.of(context).textTheme.titleLarge,
                          ),
                          const SizedBox(height: 8),
                          Text(
                            formatBDT(price),
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (product?.description != null) ...[
                  const SizedBox(height: 12),
                  Text(product!.description!),
                ],
                if (product != null && product.variants.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  for (final variant in product.variants)
                    ListTile(
                      selected: variant.id == _selectedId,
                      title: Text(variant.displayLabel),
                      subtitle: Text(
                        variant.inStock
                            ? formatBDT(variant.sellingPrice)
                            : 'Out of stock',
                      ),
                      enabled: variant.inStock,
                      onTap: variant.inStock
                          ? () => setState(() {
                              _selectedId = variant.id;
                              final max = _shop
                                  ?.findProduct(variant.id)
                                  ?.stockQuantity;
                              if (max != null && max > 0 && _qty > max) {
                                _qty = max;
                              }
                            })
                          : null,
                    ),
                ],
                const SizedBox(height: 16),
                QtyStepper(
                  value: _qty,
                  max: _maxQty,
                  onChanged: (value) => setState(() => _qty = value),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: inStock ? _add : null,
                  child: Text(inStock ? 'Add to cart' : 'Out of stock'),
                ),
              ],
            ),
    );
  }
}
