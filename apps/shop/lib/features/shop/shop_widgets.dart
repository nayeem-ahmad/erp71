import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/format/format.dart';
import '../../ui/theme.dart';
import 'cart_store.dart';
import 'shop_repository.dart';

class ShopBrandChip extends StatelessWidget {
  const ShopBrandChip({
    super.key,
    required this.name,
    this.colorHex,
    this.logoUrl,
    this.size = 32,
  });

  final String name;
  final String? colorHex;
  final String? logoUrl;
  final double size;

  @override
  Widget build(BuildContext context) {
    final color = parseHexColor(colorHex) ?? AppColors.primary;
    final logo = logoUrl?.trim();
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      clipBehavior: Clip.antiAlias,
      child: logo != null && logo.isNotEmpty
          ? Image.network(
              logo,
              width: size,
              height: size,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => _Initials(name, color, size),
            )
          : _Initials(name, color, size),
    );
  }
}

class _Initials extends StatelessWidget {
  const _Initials(this.name, this.color, this.size);

  final String name;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Text(
      _initialsOf(name),
      style: TextStyle(
        color: color,
        fontWeight: FontWeight.w700,
        fontSize: size * 0.4,
      ),
    );
  }
}

String _initialsOf(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((part) => part.isNotEmpty)
      .toList();
  if (parts.isEmpty) return '?';
  if (parts.length == 1) {
    final word = parts[0];
    return word.substring(0, word.length >= 2 ? 2 : 1).toUpperCase();
  }
  return '${parts[0].substring(0, 1)}${parts[1].substring(0, 1)}'.toUpperCase();
}

/// Square product image on the left of catalog, product, and cart rows.
class ProductPhoto extends StatelessWidget {
  const ProductPhoto({super.key, this.url, this.size = 72});

  final String? url;
  final double size;

  @override
  Widget build(BuildContext context) {
    final src = url?.trim();
    final placeholder = _PhotoPlaceholder(iconSize: size * 0.38);
    return SizedBox(
      width: size,
      height: size,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: AppColors.neutralTint,
          borderRadius: BorderRadius.circular(AppRadius.card),
          border: Border.all(color: AppColors.border),
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.card),
          child: src != null && src.isNotEmpty
              ? Image.network(
                  src,
                  width: size,
                  height: size,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => placeholder,
                )
              : placeholder,
        ),
      ),
    );
  }
}

class _PhotoPlaceholder extends StatelessWidget {
  const _PhotoPlaceholder({this.iconSize = 28});

  final double iconSize;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: AppColors.neutralTint,
      child: Center(
        child: Icon(
          Icons.image_outlined,
          color: AppColors.textHint,
          size: iconSize,
        ),
      ),
    );
  }
}

class QtyStepper extends StatelessWidget {
  const QtyStepper({
    super.key,
    required this.value,
    required this.onChanged,
    this.max,
  });

  final int value;
  final ValueChanged<int> onChanged;
  final int? max;

  @override
  Widget build(BuildContext context) {
    final atMin = value <= 1;
    final atMax = max != null && max! > 0 && value >= max!;
    final buttonStyle = IconButton.styleFrom(
      minimumSize: const Size(kTouchTarget, kTouchTarget),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      visualDensity: VisualDensity.compact,
    );
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: 'Decrease quantity',
          style: buttonStyle,
          onPressed: atMin ? null : () => onChanged(value - 1),
          icon: const Icon(Icons.remove),
        ),
        SizedBox(
          width: 28,
          child: Text(
            '$value',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleMedium,
          ),
        ),
        IconButton(
          tooltip: 'Increase quantity',
          style: buttonStyle,
          onPressed: atMax ? null : () => onChanged(value + 1),
          icon: const Icon(Icons.add),
        ),
      ],
    );
  }
}

List<Widget> shopAppBarActions(BuildContext context, WidgetRef ref) {
  final count = ref
      .watch(cartControllerProvider)
      .fold<int>(0, (sum, line) => sum + line.quantity);
  return [
    IconButton(
      tooltip: 'Cart',
      onPressed: () => context.push('/cart'),
      icon: Badge(
        isLabelVisible: count > 0,
        label: Text('$count'),
        child: const Icon(Icons.shopping_cart_outlined),
      ),
    ),
    IconButton(
      tooltip: 'Account',
      onPressed: () => context.push('/account'),
      icon: const Icon(Icons.person_outline),
    ),
  ];
}

PreferredSizeWidget shopAppBar({
  required BuildContext context,
  required WidgetRef ref,
  required String title,
  String? brandName,
  String? colorHex,
  String? logoUrl,
  List<Widget>? extraActions,
  VoidCallback? onBack,
}) {
  return AppBar(
    leading: IconButton(
      tooltip: 'Back',
      icon: const Icon(Icons.arrow_back),
      onPressed:
          onBack ??
          () => context.canPop() ? context.pop() : context.go('/home'),
    ),
    title: Row(
      children: [
        ShopBrandChip(
          name: brandName ?? title,
          colorHex: colorHex,
          logoUrl: logoUrl,
        ),
        const SizedBox(width: 8),
        Expanded(child: Text(title, overflow: TextOverflow.ellipsis)),
      ],
    ),
    actions: [...?extraActions, ...shopAppBarActions(context, ref)],
  );
}

Future<CatalogVariant?> pickVariant(
  BuildContext context,
  List<CatalogVariant> variants,
) {
  return showModalBottomSheet<CatalogVariant>(
    context: context,
    showDragHandle: true,
    builder: (ctx) {
      return ListView(
        shrinkWrap: true,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Text(
              'Choose options',
              style: Theme.of(ctx).textTheme.titleMedium,
            ),
          ),
          for (final variant in variants)
            ListTile(
              title: Text(variant.displayLabel),
              subtitle: Text(formatBDT(variant.sellingPrice)),
              enabled: variant.inStock,
              onTap: variant.inStock ? () => Navigator.pop(ctx, variant) : null,
            ),
          const SizedBox(height: 16),
        ],
      );
    },
  );
}
