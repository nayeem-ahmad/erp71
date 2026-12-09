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

class CartScreen extends ConsumerStatefulWidget {
  const CartScreen({super.key});

  @override
  ConsumerState<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends ConsumerState<CartScreen> {
  StorefrontShop? _shop;
  bool _loading = true;
  Object? _error;

  String? get _slug => ref.read(tokenStoreProvider).storefrontSlug;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final slug = _slug;
    if (slug == null) {
      setState(() {
        _loading = false;
        _error = 'Open a shop first.';
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref.read(cartControllerProvider.notifier).attach(slug);
      final shop = await ref.read(shopRepositoryProvider).catalog(slug);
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

  @override
  Widget build(BuildContext context) {
    final lines = ref.watch(cartControllerProvider);
    final shop = _shop;
    var total = 0.0;
    for (final line in lines) {
      final product = shop?.findProduct(line.productId);
      total += (product?.sellingPrice ?? 0) * line.quantity;
    }

    return Scaffold(
      appBar: shopAppBar(
        context: context,
        ref: ref,
        title: 'Cart',
        brandName: shop?.name ?? _slug ?? 'Cart',
        colorHex: shop?.brandPrimaryColor,
        logoUrl: shop?.logo,
      ),
      body: _loading
          ? const LoadingView()
          : _error != null
          ? ErrorView(
              message: _error is String
                  ? _error! as String
                  : describeError(_error),
              onRetry: _load,
            )
          : lines.isEmpty
          ? const Center(
              child: Text(
                'Your cart is empty',
                style: TextStyle(color: AppColors.textSecondary),
              ),
            )
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
              children: [
                for (final line in lines)
                  _CartLineTile(
                    line: line,
                    product: shop?.findProduct(line.productId),
                    onMinus: () => ref
                        .read(cartControllerProvider.notifier)
                        .setQuantity(line.productId, line.quantity - 1),
                    onPlus: () => ref
                        .read(cartControllerProvider.notifier)
                        .setQuantity(line.productId, line.quantity + 1),
                  ),
                const SizedBox(height: 12),
                Text(
                  'Total ${formatBDT(total)}',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ],
            ),
      bottomNavigationBar: lines.isEmpty || _loading || _error != null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                child: FilledButton(
                  onPressed: () => context.push('/checkout'),
                  child: const Text('Checkout'),
                ),
              ),
            ),
    );
  }
}

class _CartLineTile extends StatelessWidget {
  const _CartLineTile({
    required this.line,
    required this.product,
    required this.onMinus,
    required this.onPlus,
  });

  final CartLine line;
  final CatalogProduct? product;
  final VoidCallback onMinus;
  final VoidCallback onPlus;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            ProductPhoto(url: product?.imageUrl, size: 64),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    product?.name ?? line.productId,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  Text(formatBDT(product?.sellingPrice ?? 0)),
                ],
              ),
            ),
            IconButton(
              tooltip: 'Remove one',
              onPressed: onMinus,
              icon: const Icon(Icons.remove),
            ),
            Text('${line.quantity}'),
            IconButton(
              tooltip: 'Add one',
              onPressed: onPlus,
              icon: const Icon(Icons.add),
            ),
          ],
        ),
      ),
    );
  }
}
