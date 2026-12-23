import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/utils/app_version.dart';
import '../services/required_update_policy.dart';
import '../update_service.dart';
import 'update_dialog.dart';

/// Keeps every route behind a required Android update.
class MobileUpdateGate extends StatefulWidget {
  const MobileUpdateGate({
    super.key,
    required this.child,
    this.enabled,
    this.currentVersion,
    this.checkForUpdate,
  });

  final Widget child;
  final bool? enabled;
  final String? currentVersion;
  final Future<Map<String, dynamic>?> Function()? checkForUpdate;

  @override
  State<MobileUpdateGate> createState() => _MobileUpdateGateState();
}

class _MobileUpdateGateState extends State<MobileUpdateGate>
    with WidgetsBindingObserver {
  late final bool _enabled = widget.enabled ??
      (!kIsWeb &&
          !kDebugMode &&
          defaultTargetPlatform == TargetPlatform.android);
  bool _ready = false;
  bool _checking = false;
  Map<String, dynamic>? _required;

  @override
  void initState() {
    super.initState();
    if (_enabled) {
      WidgetsBinding.instance.addObserver(this);
      unawaited(_initialize());
    } else {
      _ready = true;
    }
  }

  Future<void> _initialize() async {
    try {
      final version = widget.currentVersion ?? AppConfig.version;
      final cached = await RequiredUpdatePolicy.cached(version);
      if (!mounted) return;
      if (cached != null) setState(() => _required = cached);
      // A failed or slow network check must not lock an unknown policy forever.
      await _refresh().timeout(const Duration(seconds: 8), onTimeout: () {});
    } catch (_) {
      // Offline users can continue unless a required update was already saved.
    } finally {
      if (mounted) setState(() => _ready = true);
    }
  }

  Future<void> _refresh() async {
    if (_checking) return;
    _checking = true;
    try {
      final update =
          await (widget.checkForUpdate ?? UpdateService.checkForUpdate)();
      if (update != null && update['mandatory'] == true) {
        await RequiredUpdatePolicy.remember(update);
        if (mounted) setState(() => _required = update);
      } else if (update != null && _required != null) {
        final latest = AppVersion.parse(update['latestVersion'] as String?);
        final saved = AppVersion.parse(_required!['latestVersion'] as String?);
        if (latest != null && saved != null && latest.compareTo(saved) >= 0) {
          await RequiredUpdatePolicy.clear();
          if (mounted) setState(() => _required = null);
        }
      }
    } catch (_) {
      // Keep any previously confirmed requirement while offline.
    } finally {
      _checking = false;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _enabled) unawaited(_refresh());
  }

  @override
  void dispose() {
    if (_enabled) WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_required != null) {
      return PopScope(
        canPop: false,
        child: Scaffold(
          body: SafeArea(child: UpdateDialog(updateData: _required!)),
        ),
      );
    }
    if (!_ready) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    return widget.child;
  }
}
