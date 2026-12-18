import 'package:flutter/material.dart';

import '../../../shared/ui/pill_search_field.dart';

/// Inline real-time search bar for the Audio Library.
class AudioSearchBar extends StatelessWidget {
  final TextEditingController controller;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;
  final String hintText;

  const AudioSearchBar({
    super.key,
    required this.controller,
    required this.onChanged,
    required this.onClear,
    this.hintText = 'Search sermons, topics, speakers...',
  });

  @override
  Widget build(BuildContext context) {
    return PillSearchField(
      controller: controller,
      label: 'Search audio',
      hintText: hintText,
      onChanged: onChanged,
      onClear: onClear,
    );
  }
}
