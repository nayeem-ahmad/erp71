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
  String? _group;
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
    if (oldWidget.slug != widget.slug) {
      _query.clear();
      _group = null;
      _load();
    }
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

  Future<void> _add(CatalogProduct product, {int quantity = 1}) async {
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

  Future<void> _setQty(CatalogProduct product, int quantity) async {
    await ref
        .read(cartControllerProvider.notifier)
        .setQuantity(product.id, quantity);
  }

  List<String> _groups(List<CatalogProduct> products) {
    final seen = <String>{};
    final names = <String>[];
    for (final product in products) {
      final name = product.groupName;
      if (name != null && seen.add(name)) names.add(name);
    }
    names.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    return names;
  }

  @override
  Widget build(BuildContext context) {
    final shop = _shop;
    final q = _query.text.trim().toLowerCase();
    final all = shop?.products ?? const <CatalogProduct>[];
    final groups = _groups(all);
    final products = [
      for (final product in all)
        if ((q.isEmpty || product.name.toLowerCase().contains(q)) &&
            (_group == null || product.groupName == _group))
          product,
    ];
    final cart = ref.watch(cartControllerProvider);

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
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
                  child: TextField(
                    controller: _query,
                    textInputAction: TextInputAction.search,
                    decoration: const InputDecoration(
                      hintText: 'Search products',
                      prefixIcon: Icon(Icons.search, size: 20),
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                if (groups.isNotEmpty)
                  SizedBox(
                    height: 48,
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                      scrollDirection: Axis.horizontal,
                      itemCount: groups.length + 1,
                      separatorBuilder: (_, _) => const SizedBox(width: 6),
                      itemBuilder: (context, index) {
                        final label = index == 0 ? 'All' : groups[index - 1];
                        final selected = index == 0
                            ? _group == null
                            : _group == groups[index - 1];
                        return FilterChip(
                          label: Text(label),
                          selected: selected,
                          showCheckmark: false,
                          onSelected: (_) => setState(() {
                            _group = index == 0 ? null : groups[index - 1];
                          }),
                        );
                      },
                    ),
                  ),
                Expanded(
                  child: products.isEmpty
                      ? const _EmptyCatalog()
                      : LayoutBuilder(
                          builder: (context, constraints) {
                            const gap = 8.0;
                            const pad = 12.0;
                            final width =
                                (constraints.maxWidth - pad * 2 - gap) / 2;
                            return GridView.builder(
                              padding: const EdgeInsets.fromLTRB(
                                pad,
                                12,
                                pad,
                                24,
                              ),
                              gridDelegate:
                                  SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: 2,
                                    mainAxisSpacing: gap,
                                    crossAxisSpacing: gap,
                                    mainAxisExtent: width + 148,
                                  ),
                              itemCount: products.length,
                              itemBuilder: (context, index) {
                                final product = products[index];
                                return _ProductTile(
                                  product: product,
                                  cartQty: quantityInCart(cart, product.id),
                                  onOpen: () => context.push(
                                    '/shop/${widget.slug}/p/${product.id}',
                                  ),
                                  onAdd: product.inStock
                                      ? () => _add(product)
                                      : null,
                                  onQty: product.inStock && !product.isFamily
                                      ? (qty) => _setQty(product, qty)
                                      : null,
                                );
                              },
                            );
                          },
                        ),
                ),
              ],
            ),
    );
  }
}

class _EmptyCatalog extends StatelessWidget {
  const _EmptyCatalog();

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 24, horizontal: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.inventory_2_outlined,
              size: 40,
              color: AppColors.textHint,
            ),
            SizedBox(height: 12),
            Text(
              'No products',
              textAlign: TextAlign.center,
              style: TextStyle(color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}

class _ProductTile extends StatelessWidget {
  const _ProductTile({
    required this.product,
    required this.cartQty,
    required this.onOpen,
    this.onAdd,
    this.onQty,
  });

  final CatalogProduct product;
  final int cartQty;
  final VoidCallback onOpen;
  final VoidCallback? onAdd;
  final ValueChanged<int>? onQty;

  @override
  Widget build(BuildContext context) {
    final onSale =
        product.compareAtPrice != null &&
        product.compareAtPrice! > product.sellingPrice;
    final price = product.priceVaries
        ? 'From ${formatBDT(product.sellingPrice)}'
        : formatBDT(product.sellingPrice);

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AspectRatio(
            aspectRatio: 1,
            child: Stack(
              fit: StackFit.expand,
              children: [
                InkWell(
                  onTap: onOpen,
                  child: product.inStock
                      ? ProductPhoto.fill(url: product.imageUrl)
                      : Opacity(
                          opacity: 0.55,
                          child: ProductPhoto.fill(url: product.imageUrl),
                        ),
                ),
                if (onSale)
                  const Positioned(top: 8, left: 8, child: _SaleBadge()),
                if (!product.inStock)
                  const Positioned(
                    left: 8,
                    bottom: 8,
                    child: _OutOfStockBadge(),
                  ),
              ],
            ),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (product.groupName != null)
                    Text(
                      product.groupName!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  InkWell(
                    onTap: onOpen,
                    child: Text(
                      product.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                  ),
                  if (product.isFamily)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(
                        '${product.variants.length} options',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                  const Spacer(),
                  Row(
                    children: [
                      Expanded(
                        child: Text.rich(
                          TextSpan(
                            children: [
                              TextSpan(
                                text: price,
                                style: Theme.of(context).textTheme.titleSmall,
                              ),
                              if (onSale) ...[
                                const TextSpan(text: ' '),
                                TextSpan(
                                  text: formatBDT(product.compareAtPrice),
                                  style: Theme.of(context).textTheme.bodySmall
                                      ?.copyWith(
                                        color: AppColors.textHint,
                                        decoration: TextDecoration.lineThrough,
                                      ),
                                ),
                              ],
                            ],
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (onAdd != null)
                        product.isFamily
                            ? _OptionsButton(onPressed: onAdd!)
                            : CatalogAddControl(
                                quantity: cartQty,
                                max: product.stockQuantity,
                                onAdd: onAdd!,
                                onChanged: onQty ?? (_) {},
                              ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SaleBadge extends StatelessWidget {
  const _SaleBadge();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(999),
        boxShadow: const [
          BoxShadow(
            color: Color(0x1F000000),
            blurRadius: 4,
            offset: Offset(0, 1),
          ),
        ],
      ),
      child: const Text(
        'Sale',
        style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700),
      ),
    );
  }
}

class _OutOfStockBadge extends StatelessWidget {
  const _OutOfStockBadge();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: const Color(0xC7111827),
        borderRadius: BorderRadius.circular(999),
      ),
      child: const Text(
        'Out of stock',
        style: TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w600,
          color: Colors.white,
        ),
      ),
    );
  }
}

class _OptionsButton extends StatelessWidget {
  const _OptionsButton({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 36,
      child: FilledButton(
        onPressed: onPressed,
        style: FilledButton.styleFrom(
          minimumSize: const Size(0, 36),
          padding: const EdgeInsets.symmetric(horizontal: 10),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          visualDensity: VisualDensity.compact,
          textStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
        ),
        child: const Text('Options'),
      ),
    );
  }
}
