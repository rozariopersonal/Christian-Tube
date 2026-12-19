import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';

class EnvironmentSelector extends StatelessWidget {
  final ValueChanged<AppEnvironment> onSelect;
  final bool enabled;

  const EnvironmentSelector({
    super.key,
    required this.onSelect,
    this.enabled = true,
  });

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 8,
      children: [
        for (final environment in AppEnvironment.values)
          ChoiceChip(
            label: Text(environment.name.toUpperCase()),
            selected: AppConfig.environment == environment,
            onSelected: enabled && AppConfig.environment != environment
                ? (_) => onSelect(environment)
                : null,
          ),
      ],
    );
  }
}
