import 'package:flutter/material.dart';

import '../../update/update_service.dart';

class ProfileUpdateActionService {
  static Future<void> check(
    BuildContext context, {
    Future<Map<String, dynamic>?> Function()? checkForUpdate,
    Future<void> Function(BuildContext, Map<String, dynamic>)? showPopup,
  }) async {
    final messenger = ScaffoldMessenger.of(context);
    messenger.showSnackBar(
      const SnackBar(content: Text('Checking for new releases...')),
    );
    Map<String, dynamic>? update;
    try {
      update = await (checkForUpdate ?? UpdateService.checkForUpdate)();
    } catch (_) {
      if (context.mounted) {
        messenger.showSnackBar(
          const SnackBar(
            content: Text('Could not check for updates. Please try again.'),
          ),
        );
      }
      return;
    }
    if (!context.mounted) return;
    if (update != null) {
      await (showPopup ?? UpdateService.showUpdatePopup)(context, update);
    } else {
      messenger.showSnackBar(
        SnackBar(
          content: const Text('You are on the latest version!'),
          backgroundColor: Theme.of(context).colorScheme.tertiary,
        ),
      );
    }
  }
}
