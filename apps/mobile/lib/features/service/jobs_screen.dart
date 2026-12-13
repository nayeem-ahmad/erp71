import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../ui/theme.dart';
import '../../ui/widgets.dart';
import '../crm/widgets/crm_widgets.dart';
import '../home/home_shell.dart';
import 'data/models.dart';
import 'data/service_providers.dart';

/// Assigned jobs for this technician (`GET /service/work-orders?mine=1`).
class JobsScreen extends ConsumerWidget {
  const JobsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(jobsProvider);
    final controller = ref.read(jobsProvider.notifier);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Jobs'),
        actions: const [AccountButton()],
      ),
      body: PagedListView<ServiceJob>(
        state: state,
        onRefresh: controller.refresh,
        onLoadMore: controller.loadMore,
        itemBuilder: (context, job) => ListTile(
          minTileHeight: kTouchTarget,
          title: Text(job.number),
          subtitle: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (job.customerName != null) Text(job.customerName!),
              Text(
                [
                  job.productName,
                  job.serialNumber,
                ].whereType<String>().join(' · '),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
          trailing: StatusBadge(
            _statusLabel(job.status),
            tone: _statusTone(job.status),
          ),
          onTap: () => context.push('/jobs/${job.id}'),
        ),
        empty: const EmptyView(
          icon: Icons.handyman_outlined,
          title: 'No jobs assigned',
          message: 'Jobs assigned to you will show up here.',
        ),
      ),
    );
  }
}

String _statusLabel(String status) => switch (status) {
  'OPEN' => 'Open',
  'ASSIGNED' => 'Assigned',
  'IN_PROGRESS' => 'In progress',
  'CLOSED' => 'Closed',
  _ => status,
};

Tone _statusTone(String status) => switch (status) {
  'CLOSED' => Tone.success,
  'IN_PROGRESS' => Tone.primary,
  'ASSIGNED' => Tone.warning,
  _ => Tone.neutral,
};
