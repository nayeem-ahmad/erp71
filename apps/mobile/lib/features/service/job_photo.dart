import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

import '../../ui/theme.dart';

/// Service job photos are captured on the phone. The gallery is refused
/// server-side for technicians (`UPLOAD_NOT_ALLOWED`).
const ImageSource jobPhotoImageSource = ImageSource.camera;

class JobPhoto {
  const JobPhoto({
    required this.bytes,
    required this.filename,
    required this.mimeType,
  });

  final List<int> bytes;
  final String filename;
  final String mimeType;
}

typedef JobPhotoPicker = Future<JobPhoto?> Function();

/// Takes a job photo from the camera; null when the user backs out.
/// Overridable so tests need no camera.
final jobPhotoPickerProvider = Provider<JobPhotoPicker>((ref) {
  final picker = ImagePicker();
  return () async {
    final file = await picker.pickImage(
      source: jobPhotoImageSource,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 85,
    );
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    final mime = file.mimeType ?? _mimeFromName(file.name);
    return JobPhoto(bytes: bytes, filename: file.name, mimeType: mime);
  };
});

String _mimeFromName(String name) {
  final lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic')) return 'image/heic';
  return 'image/jpeg';
}

typedef JobFix = ({double lat, double lng});
typedef JobLocationReader = Future<JobFix?> Function();

/// GPS for the photo metadata. Missing permission still lets the photo send.
final jobLocationProvider = Provider<JobLocationReader>((ref) {
  return () async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        return null;
      }
      final pos = await Geolocator.getCurrentPosition();
      return (lat: pos.latitude, lng: pos.longitude);
    } catch (_) {
      return null;
    }
  };
});

/// One camera step on a job. Never offers the gallery.
class JobPhotoButton extends ConsumerWidget {
  const JobPhotoButton({
    super.key,
    required this.label,
    this.captured = false,
    this.failed = false,
    this.onPicked,
  });

  final String label;
  final bool captured;
  final bool failed;
  final ValueChanged<JobPhoto>? onPicked;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final title = failed ? 'Retry $label' : label;
    return ListTile(
      minTileHeight: kTouchTarget,
      leading: Icon(
        failed
            ? Icons.refresh
            : captured
            ? Icons.check_circle_outline
            : Icons.photo_camera_outlined,
        color: failed
            ? AppColors.danger
            : captured
            ? AppColors.success
            : AppColors.primary,
      ),
      title: Text(title),
      onTap: () async {
        final photo = await ref.read(jobPhotoPickerProvider)();
        if (photo != null) onPicked?.call(photo);
      },
    );
  }
}
