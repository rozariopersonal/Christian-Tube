/// Validated path segments for an article announcement. Never accepts a URL.
class ArticleNoticeTarget {
  const ArticleNoticeTarget._(this.id, this.language, this.revision);

  final String id;
  final String language;
  final String? revision;

  static ArticleNoticeTarget? parse(Map<String, dynamic> data) {
    final id = data['articleId'];
    final language = data['language'];
    final revision = data['revision'];
    if (id is! String ||
        !RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(id) ||
        language is! String ||
        !RegExp(r'^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$').hasMatch(language) ||
        language.length > 32 ||
        (revision != null &&
            (revision is! String ||
                !RegExp(r'^[0-9a-f]{40}$').hasMatch(revision)))) {
      return null;
    }
    return ArticleNoticeTarget._(id, language, revision as String?);
  }

  Uri get readerUri => Uri(
    pathSegments: ['', 'article', id],
    queryParameters: {'lang': language},
  );
}
