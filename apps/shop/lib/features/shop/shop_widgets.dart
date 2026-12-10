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

/// Square product image. [size] is the side length; [ProductPhoto.fill]
/// expands to the parent (use inside an [AspectRatio] or a sized box).
class ProductPhoto extends StatelessWidget {
  const ProductPhoto({super.key, this.url, this.size = 72}) : fill = false;

  const ProductPhoto.fill({super.key, this.url}) : size = 72, fill = true;

  final String? url;
  final double size;
  final bool fill;

  @override
  Widget build(BuildContext context) {
    final src = url?.trim();
    final placeholder = _PhotoPlaceholder(iconSize: fill ? 28 : size * 0.38);
    final image = src != null && src.isNotEmpty
        ? Image.network(
            src,
            width: fill ? double.infinity : size,
            height: fill ? double.infinity : size,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => placeholder,
          )
        : placeholder;
    if (fill) {
      return ColoredBox(color: AppColors.neutralTint, child: image);
    }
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
          child: image,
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
    this.min = 1,
    this.compact = false,
  });

  final int value;
  final ValueChanged<int> onChanged;
  final int? max;
  final int min;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final atMin = value <= min;
    final atMax = max != null && max! > 0 && value >= max!;
    final side = compact ? 36.0 : kTouchTarget;
    final buttonStyle = IconButton.styleFrom(
      minimumSize: Size(side, side),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      visualDensity: VisualDensity.compact,
      foregroundColor: compact ? AppColors.primary : null,
    );
    final row = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: 'Decrease quantity',
          style: buttonStyle,
          onPressed: atMin ? null : () => onChanged(value - 1),
          icon: Icon(Icons.remove, size: compact ? 18 : 24),
        ),
        SizedBox(
          width: compact ? 22 : 28,
          child: Text(
            '$value',
            textAlign: TextAlign.center,
            style: compact
                ? Theme.of(
                    context,
                  ).textTheme.titleSmall?.copyWith(color: AppColors.primaryDark)
                : Theme.of(context).textTheme.titleMedium,
          ),
        ),
        IconButton(
          tooltip: 'Increase quantity',
          style: buttonStyle,
          onPressed: atMax ? null : () => onChanged(value + 1),
          icon: Icon(Icons.add, size: compact ? 18 : 24),
        ),
      ],
    );
    if (!compact) return row;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.primaryTint,
        borderRadius: BorderRadius.circular(AppRadius.control),
      ),
      child: row,
    );
  }
}

/// Catalog tile control: a + that adds the first unit, then a compact stepper.
class CatalogAddControl extends StatelessWidget {
  const CatalogAddControl({
    super.key,
    required this.quantity,
    required this.onAdd,
    required this.onChanged,
    this.max,
  });

  final int quantity;
  final VoidCallback onAdd;
  final ValueChanged<int> onChanged;
  final int? max;

  @override
  Widget build(BuildContext context) {
    if (quantity > 0) {
      return QtyStepper(
        value: quantity,
        max: max,
        min: 0,
        compact: true,
        onChanged: onChanged,
      );
    }
    return IconButton.filled(
      tooltip: 'Add to cart',
      onPressed: onAdd,
      style: IconButton.styleFrom(
        minimumSize: const Size(36, 36),
        maximumSize: const Size(36, 36),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.compact,
        padding: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
        ),
      ),
      icon: const Icon(Icons.add, size: 20),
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
