import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/auth_controller.dart';
import '../../core/format/format.dart';
import '../../core/format/order_ref.dart';
import '../../core/providers.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import 'cart_store.dart';
import 'shop_repository.dart';
import 'shop_widgets.dart';

class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _address = TextEditingController();
  StorefrontShop? _shop;
  List<StorefrontOrder> _orders = const [];
  bool _loading = true;
  bool _saving = false;
  Object? _error;
  String? _notice;

  String? get _slug => ref.read(tokenStoreProvider).storefrontSlug;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _phone.dispose();
    _address.dispose();
    super.dispose();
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
      final repo = ref.read(shopRepositoryProvider);
      await ref.read(cartControllerProvider.notifier).attach(slug);
      final shop = await repo.catalog(slug);
      final profile = await repo.me(slug);
      final orders = await repo.orders(slug);
      if (!mounted) return;
      _name.text = profile.name;
      _email.text = profile.email ?? '';
      _phone.text = profile.phone ?? '';
      _address.text = profile.address ?? '';
      setState(() {
        _shop = shop;
        _orders = orders;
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

  Future<void> _save() async {
    final slug = _slug;
    if (slug == null || _saving) return;
    setState(() {
      _saving = true;
      _notice = null;
    });
    try {
      await ref
          .read(shopRepositoryProvider)
          .updateMe(
            slug,
            name: _name.text.trim(),
            phone: _phone.text.trim(),
            address: _address.text.trim(),
          );
      if (!mounted) return;
      setState(() {
        _saving = false;
        _notice = 'Saved';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _notice = describeError(error);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final shop = _shop;

    return Scaffold(
      appBar: shopAppBar(
        context: context,
        ref: ref,
        title: 'Account',
        brandName: shop?.name ?? _slug ?? 'Account',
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
          : ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
              children: [
                TextField(
                  controller: _name,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'Name'),
                ),
                const SizedBox(height: 8),
                TextField(
                  readOnly: true,
                  controller: _email,
                  decoration: const InputDecoration(labelText: 'Email'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Phone'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _address,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(labelText: 'Address'),
                ),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _saving ? null : _save,
                  child: Text(_saving ? 'Saving…' : 'Save'),
                ),
                if (_notice != null) ...[
                  const SizedBox(height: 8),
                  InlineNotice(
                    message: _notice!,
                    tone: _notice == 'Saved' ? Tone.success : Tone.danger,
                  ),
                ],
                const SizedBox(height: 24),
                Text('Orders', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                if (_orders.isEmpty)
                  const Text(
                    'No orders yet',
                    style: TextStyle(color: AppColors.textSecondary),
                  )
                else
                  for (final order in _orders) _OrderTile(order: order),
                const SizedBox(height: 24),
                OutlinedButton(
                  onPressed: () =>
                      ref.read(authControllerProvider.notifier).signOut(),
                  child: const Text('Sign out'),
                ),
              ],
            ),
    );
  }
}

class _OrderTile extends StatelessWidget {
  const _OrderTile({required this.order});

  final StorefrontOrder order;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  storefrontOrderRef(order.id),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const Spacer(),
                Text(
                  order.status,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(formatBDT(order.totalAmount)),
            for (final item in order.items)
              Text(
                '${item.name} × ${item.quantity}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
          ],
        ),
      ),
    );
  }
}
