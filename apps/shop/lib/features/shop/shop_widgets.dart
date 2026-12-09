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
