import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/format/format.dart';
import '../../core/providers.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import 'cart_store.dart';
import 'shop_repository.dart';
import 'shop_widgets.dart';

class CatalogScreen extends ConsumerStatefulWidget {
  const CatalogScreen({super.key, required this.slug});

  final String slug;

  @override
  ConsumerState<CatalogScreen> createState() => _CatalogScreenState();
}

class _CatalogScreenState extends ConsumerState<CatalogScreen> {
  final _query = TextEditingController();
  StorefrontShop? _shop;
  bool _loading = true;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant CatalogScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.slug != widget.slug) _load();
  }

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref.read(cartControllerProvider.notifier).attach(widget.slug);
      final shop = await ref
          .read(shopRepositoryProvider)
          .catalog(widget.slug, force: true);
      if (!mounted) return;
      setState(() {
        _shop = shop;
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

  Future<void> _add(CatalogProduct product, int quantity) async {
    if (product.isFamily) {
      final variant = await pickVariant(context, product.variants);
      if (variant == null || !mounted) return;
      await ref
          .read(cartControllerProvider.notifier)
          .add(variant.id, quantity: quantity);
      return;
    }
    await ref
        .read(cartControllerProvider.notifier)
        .add(product.id, quantity: quantity);
  }

  @override
  Widget build(BuildContext context) {
    final shop = _shop;
    final q = _query.text.trim().toLowerCase();
    final products = [
      for (final product in shop?.products ?? const <CatalogProduct>[])
        if (q.isEmpty || product.name.toLowerCase().contains(q)) product,
    ];

    return Scaffold(
      appBar: shopAppBar(
        context: context,
        ref: ref,
        title: shop?.name ?? widget.slug,
        brandName: shop?.name ?? widget.slug,
        colorHex: shop?.brandPrimaryColor,
        logoUrl: shop?.logo,
        onBack: () => context.go('/home'),
      ),
      body: _loading
          ? const LoadingView()
          : _error != null
          ? ErrorView(message: describeError(_error), onRetry: _load)
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
              children: [
                TextField(
                  controller: _query,
                  textInputAction: TextInputAction.search,
                  decoration: const InputDecoration(
                    hintText: 'Search',
                    prefixIcon: Icon(Icons.search, size: 20),
                  ),
                  onChanged: (_) => setState(() {}),
                ),
                const SizedBox(height: 12),
                if (products.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 24),
                    child: Text(
                      'No products',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: AppColors.textSecondary),
                    ),
                  )
                else
                  for (final product in products) ...[
                    _ProductCard(
                      slug: widget.slug,
                      product: product,
                      onAdd: product.inStock
                          ? (qty) => _add(product, qty)
                          : null,
                    ),
                    const SizedBox(height: 8),
                  ],
              ],
            ),
    );
  }
}

class _ProductCard extends StatefulWidget {
  const _ProductCard({required this.slug, required this.product, this.onAdd});

  final String slug;
  final CatalogProduct product;
  final Future<void> Function(int quantity)? onAdd;

  @override
  State<_ProductCard> createState() => _ProductCardState();
}

class _ProductCardState extends State<_ProductCard> {
  int _qty = 1;

  @override
  Widget build(BuildContext context) {
    final product = widget.product;
    final price = product.priceVaries
        ? 'From ${formatBDT(product.sellingPrice)}'
        : formatBDT(product.sellingPrice);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ProductPhoto(url: product.imageUrl),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (product.groupName != null)
                    Text(
                      product.groupName!,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  InkWell(
                    onTap: () =>
                        context.push('/shop/${widget.slug}/p/${product.id}'),
                    child: Text(
                      product.name,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(price, style: Theme.of(context).textTheme.bodyMedium),
                  if (product.isFamily)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(
                        '${product.variants.length} options',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                  if (widget.onAdd != null)
                    QtyStepper(
                      value: _qty,
                      max: product.stockQuantity,
                      onChanged: (value) => setState(() => _qty = value),
                    ),
                  FilledButton(
                    onPressed: widget.onAdd == null
                        ? null
                        : () => widget.onAdd!(_qty),
                    child: Text(
                      product.inStock
                          ? (product.isFamily
                                ? 'Choose options'
                                : 'Add to cart')
                          : 'Out of stock',
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
