import 'package:flutter/material.dart';

import '../../../core/theme/app_tokens.dart';

/// Standard playback speed presets exposed in the in-place speed panel.
const List<double> kAudioSpeedPresets = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

/// Formats a speed value like `1.0` -> `1×` and `1.25` -> `1.25×`.
String formatAudioSpeed(double speed) {
  if ((speed - speed.roundToDouble()).abs() < 0.001) {
    return '${speed.round()}×';
  }
  final twoDec = speed.toStringAsFixed(2);
  if (twoDec.endsWith('0')) {
    return '${speed.toStringAsFixed(1)}×';
  }
  return '$twoDec×';
}

/// In-place playback speed picker rendered inside [FullAudioPlayerSheet].
///
/// Never opens a nested modal sheet.
class AudioSpeedPanel extends StatelessWidget {
  final double currentSpeed;
  final ValueChanged<double> onSelectSpeed;
  final VoidCallback onClose;

  const AudioSpeedPanel({
    super.key,
    required this.currentSpeed,
    required this.onSelectSpeed,
    required this.onClose,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = context.tokens;
    final primary = context.primary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
          child: Row(
            children: [
              Icon(Icons.speed_rounded, color: primary, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Playback speed',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: tokens.onSurface,
                  ),
                ),
              ),
              IconButton(
                onPressed: onClose,
                tooltip: 'Close speed panel',
                constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                icon: Icon(Icons.close_rounded, color: tokens.onSurfaceMuted),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: tokens.surfaceBorder),
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Text(
                    formatAudioSpeed(currentSpeed),
                    style: theme.textTheme.headlineMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: primary,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                SliderTheme(
                  data: SliderTheme.of(context).copyWith(
                    activeTrackColor: primary,
                    inactiveTrackColor: tokens.surfaceVariant,
                    thumbColor: primary,
                  ),
                  child: Slider(
                    value: currentSpeed.clamp(0.75, 2.0),
                    min: 0.75,
                    max: 2.0,
                    divisions: 5,
                    label: formatAudioSpeed(currentSpeed),
                    onChanged: onSelectSpeed,
                  ),
                ),
                const SizedBox(height: 12),
                ...kAudioSpeedPresets.map((preset) {
                  final isSelected = (currentSpeed - preset).abs() < 0.01;
                  final label = preset == 1.0
                      ? '${formatAudioSpeed(preset)} (Normal)'
                      : formatAudioSpeed(preset);
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Material(
                      color: isSelected
                          ? primary.withValues(alpha: 0.14)
                          : tokens.surface,
                      borderRadius: BorderRadius.circular(12),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () => onSelectSpeed(preset),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 48),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 12,
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    label,
                                    style: theme.textTheme.bodyMedium?.copyWith(
                                      fontSize: 15,
                                      fontWeight: isSelected
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                      color: isSelected
                                          ? primary
                                          : tokens.onSurface,
                                    ),
                                  ),
                                ),
                                if (isSelected)
                                  Icon(
                                    Icons.check_rounded,
                                    color: primary,
                                    size: 20,
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  );
                }),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
