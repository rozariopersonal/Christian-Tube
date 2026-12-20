import 'package:flutter/material.dart';

import '../../../core/config/app_config.dart';
import '../../../core/dimens.dart';
import '../../../shared/ui/app_choice_chip.dart';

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
      spacing: AppDimens.sm,
      runSpacing: AppDimens.sm,
      children: [
        for (final environment in AppEnvironment.values)
          AppChoiceChip(
            label: '${environment.name[0].toUpperCase()}${environment.name.substring(1)}',
            selected: AppConfig.environment == environment,
            onSelected: enabled
                ? (selected) {
                    if (selected && AppConfig.environment != environment) {
                      onSelect(environment);
                    }
                  }
                : null,
          ),
      ],
    );
  }
}
