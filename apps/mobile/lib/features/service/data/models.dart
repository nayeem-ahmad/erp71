class ServiceJob {
  const ServiceJob({
    required this.id,
    required this.number,
    required this.status,
    this.warrantyMode,
    this.diagnosedAt,
    this.ackedAt,
    this.customerName,
    this.customerPhone,
    this.productName,
    this.serialNumber,
    this.photos = const [],
    this.spareIssues = const [],
    this.spareWarehouses = const [],
    this.symptomId,
  });

  factory ServiceJob.fromJson(Map<String, dynamic> json) {
    final object = json['customerObject'];
    final objectMap = object is Map<String, dynamic> ? object : null;
    final customer = objectMap?['customer'];
    final product = objectMap?['product'];
    return ServiceJob(
      id: json['id'] as String,
      number: json['work_order_number'] as String? ?? '',
      status: json['status'] as String? ?? '',
      warrantyMode: json['warranty_mode'] as String?,
      diagnosedAt: json['diagnosed_at'] as String?,
      ackedAt: json['acked_at'] as String?,
      customerName: customer is Map<String, dynamic>
          ? customer['name'] as String?
          : null,
      customerPhone: customer is Map<String, dynamic>
          ? customer['phone'] as String?
          : null,
      productName: product is Map<String, dynamic>
          ? product['name'] as String?
          : null,
      serialNumber: objectMap?['serial_number'] as String?,
      photos: [
        for (final row in json['photos'] as List<dynamic>? ?? const [])
          if (row is Map<String, dynamic>) ServicePhoto.fromJson(row),
      ],
      spareIssues: [
        for (final row in json['spareIssues'] as List<dynamic>? ?? const [])
          if (row is Map<String, dynamic>) SpareIssue.fromJson(row),
      ],
      spareWarehouses: [
        for (final row in json['spareWarehouses'] as List<dynamic>? ?? const [])
          if (row is Map<String, dynamic>) SpareWarehouse.fromJson(row),
      ],
      symptomId:
          json['symptom_id'] as String? ??
          (json['symptom'] is Map<String, dynamic>
              ? (json['symptom'] as Map<String, dynamic>)['id'] as String?
              : null),
    );
  }

  final String id;
  final String number;
  final String status;
  final String? warrantyMode;
  final String? diagnosedAt;
  final String? ackedAt;
  final String? customerName;
  final String? customerPhone;
  final String? productName;
  final String? serialNumber;
  final List<ServicePhoto> photos;
  final List<SpareIssue> spareIssues;
  final List<SpareWarehouse> spareWarehouses;
  final String? symptomId;

  bool get isAssigned => status == 'ASSIGNED';
  bool get isInProgress => status == 'IN_PROGRESS';
  bool hasPhoto(String step) => photos.any((photo) => photo.step == step);

  SpareWarehouse? get bagWarehouse {
    for (final warehouse in spareWarehouses) {
      if (warehouse.locationKind == 'TECHNICIAN_BAG') return warehouse;
    }
    return spareWarehouses.isEmpty ? null : spareWarehouses.first;
  }
}

class ServicePhoto {
  const ServicePhoto({required this.id, required this.step});

  factory ServicePhoto.fromJson(Map<String, dynamic> json) => ServicePhoto(
    id: json['id'] as String? ?? '',
    step: json['step'] as String? ?? '',
  );

  final String id;
  final String step;
}

class SpareWarehouse {
  const SpareWarehouse({
    required this.id,
    required this.name,
    this.locationKind,
  });

  factory SpareWarehouse.fromJson(Map<String, dynamic> json) => SpareWarehouse(
    id: json['id'] as String,
    name: json['name'] as String? ?? '',
    locationKind: json['location_kind'] as String?,
  );

  final String id;
  final String name;
  final String? locationKind;
}

class SpareIssue {
  const SpareIssue({required this.id, required this.lines});

  factory SpareIssue.fromJson(Map<String, dynamic> json) => SpareIssue(
    id: json['id'] as String,
    lines: [
      for (final row in json['lines'] as List<dynamic>? ?? const [])
        if (row is Map<String, dynamic>)
          SpareLine(
            productName: row['product'] is Map<String, dynamic>
                ? (row['product'] as Map<String, dynamic>)['name'] as String?
                : null,
            quantity: row['quantity'] is num
                ? (row['quantity'] as num).toInt()
                : 0,
            role: row['role'] as String? ?? 'CONSUMED',
          ),
    ],
  );

  final String id;
  final List<SpareLine> lines;
}

class SpareLine {
  const SpareLine({this.productName, required this.quantity, this.role});

  final String? productName;
  final int quantity;
  final String? role;
}

class ServiceSymptom {
  const ServiceSymptom({required this.id, required this.label});

  factory ServiceSymptom.fromJson(Map<String, dynamic> json) => ServiceSymptom(
    id: json['id'] as String,
    label: json['label'] as String? ?? '',
  );

  final String id;
  final String label;
}

class CatalogProduct {
  const CatalogProduct({required this.id, required this.name, this.sku});

  factory CatalogProduct.fromJson(Map<String, dynamic> json) => CatalogProduct(
    id: json['id'] as String,
    name: json['name'] as String? ?? '',
    sku: json['sku'] as String?,
  );

  final String id;
  final String name;
  final String? sku;
}
