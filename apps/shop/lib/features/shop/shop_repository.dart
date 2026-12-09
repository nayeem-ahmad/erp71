import '../../core/api/storefront_session.dart';

num _asNum(Object? value) {
  if (value is num) return value;
  return num.tryParse('$value') ?? 0;
}

int _asInt(Object? value) => _asNum(value).toInt();

String? _asString(Object? value) {
  if (value is String) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }
  return null;
}

class CatalogVariant {
  const CatalogVariant({
    required this.id,
    required this.name,
    required this.label,
    required this.sellingPrice,
    required this.stockQuantity,
    this.imageUrl,
  });

  factory CatalogVariant.fromJson(Map<String, dynamic> json) => CatalogVariant(
    id: json['id'] as String,
    name: (json['name'] as String?) ?? '',
    label: (json['label'] as String?) ?? '',
    sellingPrice: _asNum(json['selling_price'] ?? json['price']),
    stockQuantity: json.containsKey('stock_quantity')
        ? _asInt(json['stock_quantity'])
        : (json['in_stock'] == true ? 1 : 0),
    imageUrl: _asString(json['image_url']),
  );

  final String id;
  final String name;
  final String label;
  final num sellingPrice;
  final int stockQuantity;
  final String? imageUrl;

  bool get inStock => stockQuantity > 0;

  String get displayLabel => label.isNotEmpty ? label : name;
}

class CatalogProduct {
  const CatalogProduct({
    required this.id,
    required this.name,
    required this.sellingPrice,
    required this.stockQuantity,
    this.compareAtPrice,
    this.imageUrl,
    this.groupName,
    this.priceVaries = false,
    this.optionNames = const [],
    this.variants = const [],
  });

  factory CatalogProduct.fromJson(Map<String, dynamic> json) {
    final variants = <CatalogVariant>[];
    final raw = json['variants'];
    if (raw is List) {
      for (final row in raw) {
        if (row is Map<String, dynamic>) {
          variants.add(CatalogVariant.fromJson(row));
        }
      }
    }
    final optionNames = <String>[];
    final names = json['option_names'];
    if (names is List) {
      for (final name in names) {
        if (name is String && name.isNotEmpty) optionNames.add(name);
      }
    }
    return CatalogProduct(
      id: json['id'] as String,
      name: json['name'] as String,
      sellingPrice: _asNum(json['selling_price'] ?? json['price']),
      compareAtPrice: json['compare_at_price'] == null
          ? null
          : _asNum(json['compare_at_price']),
      imageUrl: _asString(json['image_url']),
      groupName: _asString(json['group_name']),
      stockQuantity: _asInt(json['stock_quantity']),
      priceVaries: json['price_varies'] == true,
      optionNames: optionNames,
      variants: variants,
    );
  }

  final String id;
  final String name;
  final num sellingPrice;
  final num? compareAtPrice;
  final String? imageUrl;
  final String? groupName;
  final int stockQuantity;
  final bool priceVaries;
  final List<String> optionNames;
  final List<CatalogVariant> variants;

  bool get isFamily => variants.isNotEmpty;
  bool get inStock => stockQuantity > 0;
}

class StorefrontShop {
  const StorefrontShop({
    required this.slug,
    required this.name,
    required this.products,
    this.logo,
    this.headline,
    this.brandPrimaryColor,
  });

  factory StorefrontShop.fromJson(String slug, Map<String, dynamic> json) {
    final tenant = json['tenant'] as Map<String, dynamic>? ?? const {};
    final products = <CatalogProduct>[];
    final raw = json['all_products'];
    if (raw is List) {
      for (final row in raw) {
        if (row is Map<String, dynamic>) {
          products.add(CatalogProduct.fromJson(row));
        }
      }
    }
    final name = _asString(tenant['name']) ?? slug;
    return StorefrontShop(
      slug: slug,
      name: name,
      logo: _asString(tenant['storefront_logo']),
      headline: _asString(tenant['storefront_hero_headline']),
      brandPrimaryColor: _asString(tenant['brand_primary_color']),
      products: products,
    );
  }

  final String slug;
  final String name;
  final String? logo;
  final String? headline;
  final String? brandPrimaryColor;
  final List<CatalogProduct> products;

  CatalogProduct? findProduct(String id) {
    for (final product in products) {
      if (product.id == id) return product;
      for (final variant in product.variants) {
        if (variant.id == id) {
          return CatalogProduct(
            id: variant.id,
            name: variant.displayLabel.isNotEmpty
                ? '${product.name} · ${variant.displayLabel}'
                : product.name,
            sellingPrice: variant.sellingPrice,
            stockQuantity: variant.stockQuantity,
            imageUrl: variant.imageUrl ?? product.imageUrl,
            groupName: product.groupName,
          );
        }
      }
    }
    return null;
  }
}

class StorefrontProduct {
  const StorefrontProduct({
    required this.id,
    required this.name,
    required this.price,
    required this.inStock,
    this.compareAtPrice,
    this.description,
    this.imageUrl,
    this.familyName,
    this.optionNames = const [],
    this.variants = const [],
  });

  factory StorefrontProduct.fromJson(Map<String, dynamic> json) {
    final family = json['family'] as Map<String, dynamic>?;
    final variants = <CatalogVariant>[];
    final optionNames = <String>[];
    if (family != null) {
      final names = family['option_names'];
      if (names is List) {
        for (final name in names) {
          if (name is String && name.isNotEmpty) optionNames.add(name);
        }
      }
      final raw = family['variants'];
      if (raw is List) {
        for (final row in raw) {
          if (row is Map<String, dynamic>) {
            variants.add(CatalogVariant.fromJson(row));
          }
        }
      }
    }
    return StorefrontProduct(
      id: json['id'] as String,
      name: json['name'] as String,
      price: _asNum(json['price'] ?? json['selling_price']),
      compareAtPrice: json['compare_at_price'] == null
          ? null
          : _asNum(json['compare_at_price']),
      description: _asString(json['description']),
      imageUrl: _asString(json['image_url']),
      inStock: json['in_stock'] == true || _asInt(json['stock_quantity']) > 0,
      familyName: _asString(family?['name']),
      optionNames: optionNames,
      variants: variants,
    );
  }

  final String id;
  final String name;
  final num price;
  final num? compareAtPrice;
  final String? description;
  final String? imageUrl;
  final bool inStock;
  final String? familyName;
  final List<String> optionNames;
  final List<CatalogVariant> variants;

  bool get isFamily => variants.isNotEmpty;
}

class DeliveryPrefill {
  const DeliveryPrefill({this.address, this.area});

  final String? address;
  final String? area;
}

class CustomerProfile {
  const CustomerProfile({
    required this.id,
    required this.name,
    this.email,
    this.phone,
    this.address,
    this.lastDelivery,
  });

  factory CustomerProfile.fromJson(Map<String, dynamic> json) {
    final last = json['last_delivery'];
    DeliveryPrefill? lastDelivery;
    if (last is Map<String, dynamic>) {
      lastDelivery = DeliveryPrefill(
        address: _asString(last['address']),
        area: _asString(last['area']),
      );
    }
    return CustomerProfile(
      id: json['id'] as String,
      name: (json['name'] as String?) ?? '',
      email: _asString(json['email']),
      phone: _asString(json['phone']),
      address: _asString(json['address']),
      lastDelivery: lastDelivery,
    );
  }

  final String id;
  final String name;
  final String? email;
  final String? phone;
  final String? address;
  final DeliveryPrefill? lastDelivery;

  DeliveryPrefill get checkoutDelivery {
    final last = lastDelivery;
    if (last?.address != null) return last!;
    return DeliveryPrefill(address: address, area: null);
  }
}

class StorefrontOrderItem {
  const StorefrontOrderItem({
    required this.name,
    required this.quantity,
    required this.price,
  });

  final String name;
  final int quantity;
  final num price;
}

class StorefrontOrder {
  const StorefrontOrder({
    required this.id,
    required this.status,
    required this.totalAmount,
    this.createdAt,
    this.deliveryAddress,
    this.deliveryArea,
    this.items = const [],
  });

  factory StorefrontOrder.fromJson(Map<String, dynamic> json) {
    final items = <StorefrontOrderItem>[];
    final raw = json['items'];
    if (raw is List) {
      for (final row in raw) {
        if (row is! Map<String, dynamic>) continue;
        final product = row['product'];
        final name = product is Map<String, dynamic>
            ? (_asString(product['name']) ?? 'Item')
            : 'Item';
        items.add(
          StorefrontOrderItem(
            name: name,
            quantity: _asInt(row['quantity']),
            price: _asNum(row['priceAtOrder']),
          ),
        );
      }
    }
    DateTime? createdAt;
    final rawCreated = json['created_at'];
    if (rawCreated is String) createdAt = DateTime.tryParse(rawCreated);
    return StorefrontOrder(
      id: json['id'] as String,
      status: (json['status'] as String?) ?? 'PENDING',
      totalAmount: _asNum(json['totalAmount']),
      createdAt: createdAt,
      deliveryAddress: _asString(json['deliveryAddress']),
      deliveryArea: _asString(json['deliveryArea']),
      items: items,
    );
  }

  final String id;
  final String status;
  final num totalAmount;
  final DateTime? createdAt;
  final String? deliveryAddress;
  final String? deliveryArea;
  final List<StorefrontOrderItem> items;
}

class ShopRepository {
  ShopRepository(this._storefront);

  final StorefrontSession _storefront;

  StorefrontShop? _catalog;
  String? _catalogSlug;

  StorefrontShop? get lastCatalog => _catalog;

  Future<StorefrontShop> catalog(String slug, {bool force = false}) async {
    if (!force && _catalog != null && _catalogSlug == slug) return _catalog!;
    final json =
        await _storefront.get('/storefront/$slug') as Map<String, dynamic>;
    final shop = StorefrontShop.fromJson(slug, json);
    _catalog = shop;
    _catalogSlug = slug;
    return shop;
  }

  Future<StorefrontProduct> product(String slug, String id) async {
    final json =
        await _storefront.get('/storefront/$slug/products/$id')
            as Map<String, dynamic>;
    return StorefrontProduct.fromJson(json);
  }

  Future<StorefrontOrder> placeOrder({
    required String slug,
    required String customerName,
    required String customerEmail,
    required String customerPhone,
    required String deliveryAddress,
    required String deliveryArea,
    required List<({String productId, int quantity})> items,
  }) async {
    final json =
        await _storefront.post(
              '/storefront/$slug/orders',
              body: {
                'customerName': customerName,
                'customerEmail': customerEmail,
                'customerPhone': customerPhone,
                'deliveryAddress': deliveryAddress,
                'deliveryArea': deliveryArea,
                'items': [
                  for (final item in items)
                    {'productId': item.productId, 'quantity': item.quantity},
                ],
                'paymentMethod': 'CASH_ON_DELIVERY',
              },
            )
            as Map<String, dynamic>;
    return StorefrontOrder.fromJson(json);
  }

  Future<CustomerProfile> me(String slug) async {
    final json =
        await _storefront.get('/storefront/$slug/customer/me')
            as Map<String, dynamic>;
    return CustomerProfile.fromJson(json);
  }

  Future<CustomerProfile> updateMe(
    String slug, {
    String? name,
    String? phone,
    String? address,
  }) async {
    final json =
        await _storefront.patch(
              '/storefront/$slug/customer/me',
              body: {'name': ?name, 'phone': ?phone, 'address': ?address},
            )
            as Map<String, dynamic>;
    return CustomerProfile.fromJson(json);
  }

  Future<List<StorefrontOrder>> orders(String slug) async {
    final raw = await _storefront.get('/storefront/$slug/customer/orders');
    if (raw is! List) return const [];
    return [
      for (final row in raw)
        if (row is Map<String, dynamic>) StorefrontOrder.fromJson(row),
    ];
  }
}
