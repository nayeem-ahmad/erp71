import '../../core/api/api_client.dart';
import '../../core/auth/token_store.dart';

/// Public shop card from My shops / Discover. No tenant ids, emails, or phones.
class ShopCard {
  const ShopCard({
    required this.slug,
    required this.name,
    this.logo,
    this.headline,
    this.brandPrimaryColor,
  });

  factory ShopCard.fromJson(Map<String, dynamic> json) => ShopCard(
    slug: json['slug'] as String,
    name: json['name'] as String,
    logo: json['storefront_logo'] as String?,
    headline: json['storefront_hero_headline'] as String?,
    brandPrimaryColor: json['brand_primary_color'] as String?,
  );

  final String slug;
  final String name;
  final String? logo;
  final String? headline;
  final String? brandPrimaryColor;
}

class ShopperRepository {
  ShopperRepository(this._api, this._tokens);

  final ApiClient _api;
  final TokenStore _tokens;

  Future<List<ShopCard>> myShops() async {
    final raw = await _api.get('/shopper/me/shops');
    return _cards(raw);
  }

  Future<List<ShopCard>> directory({String? q}) async {
    final query = q?.trim();
    final raw = await _api.get(
      '/shopper/directory',
      query: {if (query != null && query.isNotEmpty) 'q': query},
    );
    return _cards(raw);
  }

  /// Mints a storefront session for [slug] and stores `access_token` + slug.
  Future<void> enter(String slug) async {
    final json =
        await _api.post('/shopper/shops/$slug/enter') as Map<String, dynamic>;
    await _tokens.saveStorefront(
      access: json['access_token'] as String,
      slug: slug,
    );
  }

  List<ShopCard> _cards(Object? raw) {
    if (raw is! List) return const [];
    return [
      for (final row in raw)
        if (row is Map<String, dynamic>) ShopCard.fromJson(row),
    ];
  }
}
