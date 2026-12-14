import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/auth/auth_controller.dart';
import '../../ui/widgets.dart';
import 'data/models.dart';
import 'data/service_providers.dart';
import 'job_photo.dart';

const _photoSteps = <(String, String)>[
  ('DIAGNOSIS', 'Diagnosis'),
  ('OLD_SPARE', 'Old spare'),
  ('NEW_SPARE', 'New spare'),
  ('DELIVERY', 'Delivery'),
];

/// One assigned job: start, diagnose, camera proof, bag spares, OTP, close.
class JobDetailScreen extends ConsumerStatefulWidget {
  const JobDetailScreen({super.key, required this.jobId});

  final String jobId;

  @override
  ConsumerState<JobDetailScreen> createState() => _JobDetailScreenState();
}

class _JobDetailScreenState extends ConsumerState<JobDetailScreen> {
  String? _symptomId;
  bool _physicalDamage = false;
  final _otp = TextEditingController();
  final _productSearch = TextEditingController();
  CatalogProduct? _product;
  List<CatalogProduct> _productHits = const [];
  int _quantity = 1;
  String? _warehouseId;
  final _failedPhotos = <String>{};
  String? _busy;
  bool _searching = false;

  @override
  void dispose() {
    _otp.dispose();
    _productSearch.dispose();
    super.dispose();
  }

  Future<void> _run(String key, Future<void> Function() action) async {
    setState(() => _busy = key);
    try {
      await action();
    } on ApiException catch (e) {
      showToast(e.message, tone: Tone.danger);
    } catch (_) {
      showToast('Something went wrong. Try again.', tone: Tone.danger);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _reload() async {
    ref.invalidate(jobProvider(widget.jobId));
    ref.invalidate(jobsProvider);
    await ref.read(jobProvider(widget.jobId).future);
  }

  @override
  Widget build(BuildContext context) {
    final jobAsync = ref.watch(jobProvider(widget.jobId));
    final symptoms =
        ref.watch(symptomsProvider).value ?? const <ServiceSymptom>[];
    final workspace = ref.watch(activeWorkspaceProvider);
    final canClose = workspace?.can('CLOSE_SERVICE_JOB') ?? false;

    return Scaffold(
      appBar: AppBar(title: Text(jobAsync.value?.number ?? 'Job')),
      body: jobAsync.when(
        loading: () => const LoadingView(),
        error: (error, _) => ErrorView(
          message: describeError(error),
          onRetry: () => ref.invalidate(jobProvider(widget.jobId)),
        ),
        data: (job) => ListView(
          padding: const EdgeInsets.all(12),
          children: [
            _Header(job: job),
            if (job.isAssigned) ...[
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _busy != null
                    ? null
                    : () => _run('start', () async {
                        await ref
                            .read(serviceRepositoryProvider)
                            .start(widget.jobId);
                        await _reload();
                        showToast('Job started', tone: Tone.success);
                      }),
                child: Text(_busy == 'start' ? 'Starting…' : 'Start job'),
              ),
            ],
            if (job.isInProgress) ...[
              const SizedBox(height: 12),
              _DiagnoseCard(
                symptoms: symptoms,
                symptomId: _symptomId ?? job.symptomId,
                physicalDamage: _physicalDamage,
                diagnosed: job.diagnosedAt != null,
                busy: _busy == 'diagnose',
                onSymptom: (id) => setState(() => _symptomId = id),
                onDamage: (value) => setState(() => _physicalDamage = value),
                onSave: () {
                  final id = _symptomId ?? job.symptomId;
                  if (id == null || id.isEmpty) {
                    showToast('Pick a symptom', tone: Tone.danger);
                    return;
                  }
                  _run('diagnose', () async {
                    await ref
                        .read(serviceRepositoryProvider)
                        .diagnose(
                          widget.jobId,
                          symptomId: id,
                          physicalDamage: _physicalDamage,
                        );
                    await _reload();
                    showToast('Diagnosed', tone: Tone.success);
                  });
                },
              ),
              const SizedBox(height: 12),
              SectionCard(
                title: 'Photos',
                child: Column(
                  children: [
                    for (final (step, label) in _photoSteps)
                      JobPhotoButton(
                        label: label,
                        captured: job.hasPhoto(step),
                        failed: _failedPhotos.contains(step),
                        onPicked: (photo) => _upload(step, photo),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              _SparesCard(
                job: job,
                warehouseId: _warehouseId ?? job.bagWarehouse?.id,
                product: _product,
                hits: _productHits,
                searching: _searching,
                quantity: _quantity,
                search: _productSearch,
                busy: _busy == 'spare',
                onWarehouse: (id) => setState(() => _warehouseId = id),
                onQuantity: (value) => setState(() => _quantity = value),
                onSearch: _searchProducts,
                onPick: (product) => setState(() {
                  _product = product;
                  _productSearch.text = product.name;
                  _productHits = const [];
                }),
                onIssue: () {
                  final warehouseId = _warehouseId ?? job.bagWarehouse?.id;
                  final product = _product;
                  if (warehouseId == null) {
                    showToast('Pick a warehouse', tone: Tone.danger);
                    return;
                  }
                  if (product == null) {
                    showToast('Pick a spare', tone: Tone.danger);
                    return;
                  }
                  _run('spare', () async {
                    await ref
                        .read(serviceRepositoryProvider)
                        .issueSpare(
                          widget.jobId,
                          warehouseId: warehouseId,
                          productId: product.id,
                          quantity: _quantity,
                        );
                    await _reload();
                    showToast('Spare issued', tone: Tone.success);
                  });
                },
              ),
              const SizedBox(height: 12),
              SectionCard(
                title: 'Delivery OTP',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (job.ackedAt != null)
                      const Text('Customer acknowledged delivery.')
                    else ...[
                      TextField(
                        controller: _otp,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Code from the customer',
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: _busy != null
                                  ? null
                                  : () => _run('otp-send', () async {
                                      await ref
                                          .read(serviceRepositoryProvider)
                                          .ack(widget.jobId);
                                      showToast(
                                        'Code sent',
                                        tone: Tone.success,
                                      );
                                    }),
                              child: Text(
                                _busy == 'otp-send' ? 'Sending…' : 'Send code',
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton(
                              onPressed: _busy != null
                                  ? null
                                  : () => _run('otp', () async {
                                      await ref
                                          .read(serviceRepositoryProvider)
                                          .ack(
                                            widget.jobId,
                                            otp: _otp.text.trim(),
                                          );
                                      await _reload();
                                      showToast(
                                        'Delivery acknowledged',
                                        tone: Tone.success,
                                      );
                                    }),
                              child: Text(
                                _busy == 'otp' ? 'Checking…' : 'Confirm',
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              if (canClose) ...[
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: _busy != null
                      ? null
                      : () => _run('close', () async {
                          await ref
                              .read(serviceRepositoryProvider)
                              .close(widget.jobId);
                          await _reload();
                          showToast('Job closed', tone: Tone.success);
                        }),
                  child: Text(_busy == 'close' ? 'Closing…' : 'Close job'),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _upload(String step, JobPhoto photo) async {
    setState(() => _failedPhotos.remove(step));
    await _run('photo-$step', () async {
      try {
        final fix = await ref.read(jobLocationProvider)();
        await ref
            .read(serviceRepositoryProvider)
            .uploadPhoto(
              widget.jobId,
              photo: photo,
              step: step,
              lat: fix?.lat,
              lng: fix?.lng,
            );
        await _reload();
      } catch (e) {
        if (mounted) setState(() => _failedPhotos.add(step));
        rethrow;
      }
    });
  }

  Future<void> _searchProducts(String query) async {
    if (query.trim().length < 2) {
      setState(() => _productHits = const []);
      return;
    }
    setState(() => _searching = true);
    try {
      final hits = await ref
          .read(serviceRepositoryProvider)
          .searchProducts(query);
      if (mounted) setState(() => _productHits = hits);
    } on ApiException catch (e) {
      showToast(e.message, tone: Tone.danger);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.job});

  final ServiceJob job;

  @override
  Widget build(BuildContext context) {
    return SectionCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  job.number,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              StatusBadge(job.status.replaceAll('_', ' ')),
            ],
          ),
          if (job.customerName != null) ...[
            const SizedBox(height: 8),
            Text(job.customerName!),
          ],
          if (job.productName != null) Text(job.productName!),
          if (job.serialNumber != null)
            Text(
              'S/N ${job.serialNumber}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          if (job.warrantyMode != null)
            Text(
              job.warrantyMode == 'WARRANTY' ? 'Warranty' : 'Chargeable',
              style: Theme.of(context).textTheme.bodySmall,
            ),
        ],
      ),
    );
  }
}

class _DiagnoseCard extends StatelessWidget {
  const _DiagnoseCard({
    required this.symptoms,
    required this.symptomId,
    required this.physicalDamage,
    required this.diagnosed,
    required this.busy,
    required this.onSymptom,
    required this.onDamage,
    required this.onSave,
  });

  final List<ServiceSymptom> symptoms;
  final String? symptomId;
  final bool physicalDamage;
  final bool diagnosed;
  final bool busy;
  final ValueChanged<String> onSymptom;
  final ValueChanged<bool> onDamage;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    return SectionCard(
      title: 'Diagnosis',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DropdownButtonFormField<String>(
            initialValue: symptoms.any((s) => s.id == symptomId)
                ? symptomId
                : null,
            decoration: const InputDecoration(labelText: 'Symptom'),
            items: [
              for (final symptom in symptoms)
                DropdownMenuItem(value: symptom.id, child: Text(symptom.label)),
            ],
            onChanged: diagnosed
                ? null
                : (value) {
                    if (value != null) onSymptom(value);
                  },
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Physical damage'),
            value: physicalDamage,
            onChanged: diagnosed ? null : onDamage,
          ),
          if (!diagnosed)
            FilledButton(
              onPressed: busy ? null : onSave,
              child: Text(busy ? 'Saving…' : 'Save diagnosis'),
            ),
        ],
      ),
    );
  }
}

class _SparesCard extends StatelessWidget {
  const _SparesCard({
    required this.job,
    required this.warehouseId,
    required this.product,
    required this.hits,
    required this.searching,
    required this.quantity,
    required this.search,
    required this.busy,
    required this.onWarehouse,
    required this.onQuantity,
    required this.onSearch,
    required this.onPick,
    required this.onIssue,
  });

  final ServiceJob job;
  final String? warehouseId;
  final CatalogProduct? product;
  final List<CatalogProduct> hits;
  final bool searching;
  final int quantity;
  final TextEditingController search;
  final bool busy;
  final ValueChanged<String> onWarehouse;
  final ValueChanged<int> onQuantity;
  final ValueChanged<String> onSearch;
  final ValueChanged<CatalogProduct> onPick;
  final VoidCallback onIssue;

  @override
  Widget build(BuildContext context) {
    return SectionCard(
      title: 'Issue spare',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (job.spareWarehouses.isNotEmpty)
            DropdownButtonFormField<String>(
              initialValue: job.spareWarehouses.any((w) => w.id == warehouseId)
                  ? warehouseId
                  : job.bagWarehouse?.id,
              decoration: const InputDecoration(labelText: 'Warehouse'),
              items: [
                for (final warehouse in job.spareWarehouses)
                  DropdownMenuItem(
                    value: warehouse.id,
                    child: Text(warehouse.name),
                  ),
              ],
              onChanged: (value) {
                if (value != null) onWarehouse(value);
              },
            ),
          const SizedBox(height: 8),
          TextField(
            controller: search,
            decoration: InputDecoration(
              labelText: 'Spare product',
              suffixIcon: searching
                  ? const Padding(
                      padding: EdgeInsets.all(12),
                      child: SizedBox.square(
                        dimension: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    )
                  : const Icon(Icons.search),
            ),
            onChanged: onSearch,
          ),
          for (final hit in hits)
            ListTile(
              dense: true,
              title: Text(hit.name),
              subtitle: hit.sku == null ? null : Text(hit.sku!),
              onTap: () => onPick(hit),
            ),
          Row(
            children: [
              const Text('Qty'),
              IconButton(
                onPressed: quantity > 1 ? () => onQuantity(quantity - 1) : null,
                icon: const Icon(Icons.remove),
              ),
              Text('$quantity'),
              IconButton(
                onPressed: () => onQuantity(quantity + 1),
                icon: const Icon(Icons.add),
              ),
            ],
          ),
          FilledButton(
            onPressed: busy ? null : onIssue,
            child: Text(busy ? 'Issuing…' : 'Issue spare'),
          ),
          for (final issue in job.spareIssues)
            for (final line in issue.lines)
              if (line.role != 'RETURNED')
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    '${line.productName ?? 'Spare'} × ${line.quantity}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
        ],
      ),
    );
  }
}
