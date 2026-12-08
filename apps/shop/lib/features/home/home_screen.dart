import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_exception.dart';
import '../../core/auth/auth_controller.dart';
import '../../core/providers.dart';
import '../../core/shop_code.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import 'shopper_repository.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  final _code = TextEditingController();
  List<ShopCard> _mine = const [];
  List<ShopCard> _directory = const [];
  bool _loading = true;
  bool _entering = false;
  Object? _error;
  String? _enterError;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(shopperRepositoryProvider);
      final results = await Future.wait([repo.myShops(), repo.directory()]);
      if (!mounted) return;
      setState(() {
        _mine = results[0];
        _directory = results[1];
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

  Future<void> _submitCode() => _enter(_code.text);

  Future<void> _enter(String raw) async {
    if (_entering) return;
    final slug = parseShopCode(raw);
    if (slug.isEmpty) {
      setState(() => _enterError = 'Enter a shop code.');
      return;
    }
    setState(() {
      _entering = true;
      _enterError = null;
    });
    try {
      await ref.read(shopperRepositoryProvider).enter(slug);
      if (!mounted) return;
      context.go('/shop/$slug');
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _enterError = e.message;
        _entering = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _enterError = 'Something went wrong. Try again.';
        _entering = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My shops'),
        actions: [
          PopupMenuButton<String>(
            onSelected: (value) {
              if (value == 'sign-out') {
                ref.read(authControllerProvider.notifier).signOut();
              }
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'sign-out', child: Text('Sign out')),
            ],
          ),
        ],
      ),
      body: _loading
          ? const LoadingView()
          : _error != null
          ? ErrorView(message: describeError(_error), onRetry: _load)
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
              children: [
                if (_mine.isNotEmpty) ...[
                  for (final shop in _mine) ...[
                    _ShopCardTile(
                      shop: shop,
                      onTap: _entering ? null : () => _enter(shop.slug),
                    ),
                    const SizedBox(height: 8),
                  ],
                  const SizedBox(height: 12),
                ],
                Text(
                  'Enter code',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _code,
                  enabled: !_entering,
                  textInputAction: TextInputAction.done,
                  textCapitalization: TextCapitalization.none,
                  autocorrect: false,
                  decoration: const InputDecoration(
                    hintText: 'Shop code or store URL',
                  ),
                  onSubmitted: (_) => _submitCode(),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _entering ? null : _submitCode,
                  child: Text(_entering ? 'Opening…' : 'Enter'),
                ),
                if (_enterError != null) ...[
                  const SizedBox(height: 8),
                  InlineNotice(message: _enterError!, tone: Tone.danger),
                ],
                const SizedBox(height: 24),
                Text(
                  'Discover',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                if (_directory.isEmpty)
                  const _DiscoverEmpty()
                else
                  for (final shop in _directory) ...[
                    _ShopCardTile(
                      shop: shop,
                      onTap: _entering ? null : () => _enter(shop.slug),
                    ),
                    const SizedBox(height: 8),
                  ],
              ],
            ),
    );
  }
}

class _DiscoverEmpty extends StatelessWidget {
  const _DiscoverEmpty();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.symmetric(vertical: 24),
      child: Column(
        children: [
          Icon(Icons.storefront_outlined, size: 40, color: AppColors.textHint),
          SizedBox(height: 8),
          Text(
            'No shops to discover yet',
            textAlign: TextAlign.center,
            style: TextStyle(color: AppColors.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _ShopCardTile extends StatelessWidget {
  const _ShopCardTile({required this.shop, this.onTap});

  final ShopCard shop;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final headline = shop.headline?.trim();
    return Card(
      child: ListTile(
        onTap: onTap,
        leading: _BrandChip(shop: shop),
        title: Text(shop.name, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: headline == null || headline.isEmpty
            ? null
            : Text(headline, maxLines: 2, overflow: TextOverflow.ellipsis),
        trailing: const Icon(Icons.chevron_right),
      ),
    );
  }
}

/// Brand colour tints this shop's header chip only, not the app chrome.
class _BrandChip extends StatelessWidget {
  const _BrandChip({required this.shop});

  final ShopCard shop;

  @override
  Widget build(BuildContext context) {
    final color = _parseHexColor(shop.brandPrimaryColor) ?? AppColors.primary;
    final logo = shop.logo?.trim();
    return Container(
      width: 40,
      height: 40,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      clipBehavior: Clip.antiAlias,
      child: logo != null && logo.isNotEmpty
          ? Image.network(
              logo,
              width: 40,
              height: 40,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => _Initials(shop.name, color),
            )
          : _Initials(shop.name, color),
    );
  }
}

class _Initials extends StatelessWidget {
  const _Initials(this.name, this.color);

  final String name;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Text(
      _initialsOf(name),
      style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 13),
    );
  }
}

Color? _parseHexColor(String? raw) {
  if (raw == null) return null;
  var hex = raw.trim();
  if (hex.startsWith('#')) hex = hex.substring(1);
  if (hex.length == 3) {
    hex = hex.split('').map((c) => '$c$c').join();
  }
  if (hex.length != 6) return null;
  final value = int.tryParse(hex, radix: 16);
  if (value == null) return null;
  return Color(0xFF000000 | value);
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
