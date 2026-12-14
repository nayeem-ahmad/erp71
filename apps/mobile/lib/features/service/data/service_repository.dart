import '../../../core/api/api_client.dart';
import '../../crm/data/crm_repository.dart' show Paged;
import '../job_photo.dart';
import 'models.dart';

class ServiceRepository {
  ServiceRepository(this._api);

  final ApiClient _api;

  Future<Paged<ServiceJob>> jobs({int page = 1}) async {
    final result = await _api.getPage(
      '/service/work-orders',
      query: {'mine': '1', 'page': '$page', 'limit': '20'},
    );
    return Paged(
      [
        for (final row in result.items)
          if (row is Map<String, dynamic>) ServiceJob.fromJson(row),
      ],
      total: result.total,
      hasMore: result.hasMore,
    );
  }

  Future<ServiceJob> job(String id) async {
    final json = await _api.get('/service/work-orders/$id');
    return ServiceJob.fromJson(json as Map<String, dynamic>);
  }

  Future<List<ServiceSymptom>> symptoms() async {
    final json = await _api.get('/service/symptoms');
    final rows = json is List ? json : const [];
    return [
      for (final row in rows)
        if (row is Map<String, dynamic>) ServiceSymptom.fromJson(row),
    ];
  }

  Future<ServiceJob> start(String id) async {
    final json = await _api.post('/service/work-orders/$id/start');
    return ServiceJob.fromJson(json as Map<String, dynamic>);
  }

  Future<ServiceJob> diagnose(
    String id, {
    required String symptomId,
    required bool physicalDamage,
  }) async {
    final json = await _api.post(
      '/service/work-orders/$id/diagnose',
      body: {'symptomId': symptomId, 'physicalDamage': physicalDamage},
    );
    return ServiceJob.fromJson(json as Map<String, dynamic>);
  }

  Future<ServiceJob> ack(String id, {String? otp}) async {
    final json = await _api.post(
      '/service/work-orders/$id/ack',
      body: {if (otp != null && otp.isNotEmpty) 'otp': otp},
    );
    return ServiceJob.fromJson(json as Map<String, dynamic>);
  }

  Future<ServiceJob> close(String id) async {
    final json = await _api.post('/service/work-orders/$id/close');
    return ServiceJob.fromJson(json as Map<String, dynamic>);
  }

  Future<void> issueSpare(
    String id, {
    required String warehouseId,
    required String productId,
    required int quantity,
  }) async {
    await _api.post(
      '/service/work-orders/$id/spares',
      body: {
        'warehouseId': warehouseId,
        'lines': [
          {'productId': productId, 'quantity': quantity},
        ],
      },
    );
  }

  Future<void> uploadPhoto(
    String id, {
    required JobPhoto photo,
    required String step,
    double? lat,
    double? lng,
  }) async {
    await _api.postMultipart(
      '/service/work-orders/$id/photos',
      bytes: photo.bytes,
      filename: photo.filename,
      fields: {
        'step': step,
        'captureSource': 'CAMERA',
        if (lat != null) 'lat': '$lat',
        if (lng != null) 'lng': '$lng',
        'fileName': photo.filename,
      },
    );
  }

  Future<List<CatalogProduct>> searchProducts(String search) async {
    final result = await _api.getPage(
      '/products',
      query: {'search': search.trim(), 'limit': '20'},
    );
    return [
      for (final row in result.items)
        if (row is Map<String, dynamic>) CatalogProduct.fromJson(row),
    ];
  }
}
