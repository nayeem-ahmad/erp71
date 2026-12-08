import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/format/order_ref.dart';
import '../../core/providers.dart';
import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import 'cart_store.dart';
import 'shop_repository.dart';
import 'shop_widgets.dart';

class CheckoutScreen extends ConsumerStatefulWidget {
  const CheckoutScreen({super.key});

  @override
  ConsumerState<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends ConsumerState<CheckoutScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _address = TextEditingController();
  final _area = TextEditingController();
  StorefrontShop? _shop;
  bool _loading = true;
  bool _submitting = false;
  Object? _error;
  String? _formError;
  String? _orderRef;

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
    _area.dispose();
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
      final me = await repo.me(slug);
      if (!mounted) return;
      final delivery = me.checkoutDelivery;
      _name.text = me.name;
      _email.text = me.email ?? '';
      _phone.text = me.phone ?? '';
      _address.text = delivery.address ?? '';
      _area.text = delivery.area ?? '';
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

  Future<void> _placeOrder() async {
    if (_submitting) return;
    final slug = _slug;
    final shop = _shop;
    if (slug == null || shop == null) return;
    final name = _name.text.trim();
    final email = _email.text.trim();
    final phone = _phone.text.trim();
    final address = _address.text.trim();
    final area = _area.text.trim();
    if (name.isEmpty || email.isEmpty || address.isEmpty) {
      setState(
        () => _formError = 'Name, email, and delivery address are required.',
      );
      return;
    }
    final lines = ref.read(cartControllerProvider);
    if (lines.isEmpty) {
      setState(() => _formError = 'Your cart is empty.');
      return;
    }
    setState(() {
      _submitting = true;
      _formError = null;
    });
    try {
      final order = await ref
          .read(shopRepositoryProvider)
          .placeOrder(
            slug: slug,
            customerName: name,
            customerEmail: email,
            customerPhone: phone,
            deliveryAddress: address,
            deliveryArea: area,
            items: [
              for (final line in lines)
                (productId: line.productId, quantity: line.quantity),
            ],
          );
      await ref.read(cartControllerProvider.notifier).clear();
      if (!mounted) return;
      setState(() {
        _orderRef = storefrontOrderRef(order.id);
        _submitting = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _formError = describeError(error);
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final shop = _shop;
    final lines = ref.watch(cartControllerProvider);

    return Scaffold(
      appBar: shopAppBar(
        context: context,
        ref: ref,
        title: 'Checkout',
        brandName: shop?.name ?? _slug ?? 'Checkout',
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
          : _orderRef != null
          ? _Confirmation(orderRef: _orderRef!)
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
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  autocorrect: false,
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
                  decoration: const InputDecoration(
                    labelText: 'Delivery address',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _area,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'Area'),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Cash on delivery',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.text,
                  ),
                ),
                const SizedBox(height: 12),
                for (final line in lines)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Text(
                      '${shop?.findProduct(line.productId)?.name ?? line.productId} × ${line.quantity}',
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                  ),
                if (_formError != null) ...[
                  const SizedBox(height: 8),
                  InlineNotice(message: _formError!, tone: Tone.danger),
                ],
              ],
            ),
      bottomNavigationBar: _loading || _error != null || _orderRef != null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                child: FilledButton(
                  onPressed: _submitting ? null : _placeOrder,
                  child: Text(_submitting ? 'Placing…' : 'Place order'),
                ),
              ),
            ),
    );
  }
}

class _Confirmation extends StatelessWidget {
  const _Confirmation({required this.orderRef});

  final String orderRef;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(
            Icons.check_circle_outline,
            size: 40,
            color: AppColors.success,
          ),
          const SizedBox(height: 12),
          Text('Order placed', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(orderRef, style: Theme.of(context).textTheme.titleLarge),
        ],
      ),
    );
  }
}
