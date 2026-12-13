import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_controller.dart';
import '../../../core/providers.dart';
import '../../crm/data/crm_providers.dart';
import '../../crm/data/crm_repository.dart' show Paged;
import 'models.dart';
import 'service_repository.dart';

final serviceRepositoryProvider = Provider<ServiceRepository>(
  (ref) => ServiceRepository(ref.watch(apiClientProvider)),
);

void _watchContext(Ref ref) {
  ref.watch(activeWorkspaceProvider.select((w) => w?.id));
  ref.watch(activeBranchProvider.select((b) => b?.id));
}

class JobsController extends PagedController<ServiceJob> {
  @override
  Future<Paged<ServiceJob>> fetch(int page) =>
      ref.read(serviceRepositoryProvider).jobs(page: page);
}

final jobsProvider =
    NotifierProvider.autoDispose<JobsController, PagedState<ServiceJob>>(
      JobsController.new,
    );

final jobProvider = FutureProvider.autoDispose.family<ServiceJob, String>((
  ref,
  id,
) {
  _watchContext(ref);
  return ref.watch(serviceRepositoryProvider).job(id);
});

final symptomsProvider = FutureProvider.autoDispose<List<ServiceSymptom>>((
  ref,
) {
  _watchContext(ref);
  return ref.watch(serviceRepositoryProvider).symptoms();
});
