/// Redirects non-admin users away from `/admin/analytics` to `/profile`.
String? adminAnalyticsRedirect(bool isAdmin) => isAdmin ? null : '/profile';
