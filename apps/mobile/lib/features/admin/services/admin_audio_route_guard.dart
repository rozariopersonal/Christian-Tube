/// Keeps the audio processor route restricted to the authenticated admin.
String? adminAudioProcessorRedirect(bool isAdmin) =>
    isAdmin ? null : '/profile';
