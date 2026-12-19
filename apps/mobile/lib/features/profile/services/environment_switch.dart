import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';

Future<bool> confirmEnvironmentSwitch(BuildContext context, AppEnvironment environment) async {
  return await showDialog<bool>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      scrollable: true,
      title: Text('Switch to ${environment.name.toUpperCase()}?'),
      content: const Text(
        'This signs you out, clears local data and offline downloads, and restarts the app at onboarding.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogContext, false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialogContext, true),
          child: const Text('Switch environment'),
        ),
      ],
    ),
  ) ?? false;
}

Future<void> performEnvironmentSwitch({
  required AppEnvironment environment,
  required Future<void> Function() signOut,
  required Future<void> Function(AppEnvironment) select,
  required void Function() restart,
}) async {
  await signOut();
  await select(environment);
  restart();
}

Future<void> requestEnvironmentSwitch({
  required bool Function() isAllowed,
  required Future<bool> Function() confirm,
  required void Function(bool) setBusy,
  required void Function() onError,
  required Future<void> Function() perform,
}) async {
  if (!isAllowed()) return;
  if (!await confirm() || !isAllowed()) return;
  setBusy(true);
  try {
    await perform();
  } catch (_) {
    setBusy(false);
    onError();
  }
}
