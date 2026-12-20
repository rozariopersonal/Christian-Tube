/// Maps links to the former tabbed settings screen to their destinations.
String legacyProfileSettingsLocation(Uri uri) {
  final tab = uri.queryParameters['tab']?.toLowerCase();
  final section = uri.queryParameters['section']?.toLowerCase();
  if (tab == 'app' || tab == 'system') return '/profile/settings/app';
  if (tab == 'content' || tab == 'preferences') {
    if (section == 'channels') return '/channels';
    if (section == 'bible') return '/profile/settings/bible';
    return '/profile/settings/language';
  }
  return '/profile/settings/appearance';
}
