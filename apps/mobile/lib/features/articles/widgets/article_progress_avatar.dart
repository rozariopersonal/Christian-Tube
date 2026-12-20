import 'package:flutter/material.dart';
import '../../../core/theme/app_tokens.dart';

class ArticleProgressAvatar extends StatelessWidget {
  final double progress;
  final double size;
  final bool showZero;
  const ArticleProgressAvatar(
      {super.key,
      required this.progress,
      this.size = 42,
      this.showZero = false});

  @override
  Widget build(BuildContext context) {
    final t = context.tokens;
    final p = progress.clamp(0.0, 1.0);
    final done = p >= 1;
    final success = t.success;
    return Semantics(
      label:
          done ? 'Completed' : 'Reading progress ${(p * 100).round()} percent',
      child: ExcludeSemantics(
        child: SizedBox.square(
          dimension: size,
          child: Stack(alignment: Alignment.center, children: [
            if (done)
              DecoratedBox(
                  decoration:
                      BoxDecoration(color: success, shape: BoxShape.circle),
                  child: SizedBox.square(
                      dimension: size,
                      child: Icon(Icons.check_rounded,
                          color: Theme.of(context).colorScheme.onTertiary,
                          size: size * .58)))
            else ...[
              CircularProgressIndicator(
                  value: p,
                  strokeWidth: 2.5,
                  backgroundColor: t.surfaceBorder,
                  color: t.accent),
              if (p > 0 || showZero)
                Text('${(p * 100).round()}%',
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: t.accentText, fontWeight: FontWeight.bold))
              else
                Icon(Icons.auto_stories_rounded,
                    color: t.accentText, size: size * .5),
            ],
          ]),
        ),
      ),
    );
  }
}
