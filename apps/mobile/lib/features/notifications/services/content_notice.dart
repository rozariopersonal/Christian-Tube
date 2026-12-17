import '../../articles/models/article_notice_target.dart';

/// Versioned, route-free content notice. Unknown kinds stay readable but
/// never run catalog side effects or open a route supplied by the server.
class ContentNotice {
  const ContentNotice({
    required this.id,
    required this.kind,
    required this.title,
    required this.body,
    required this.publishedAt,
    this.channelId,
    this.channelName,
    this.article,
  });

  final String id;
  final String kind;
  final String title;
  final String body;
  final DateTime publishedAt;
  final String? channelId;
  final String? channelName;
  final ArticleNoticeTarget? article;

  static String? validChannelId(Object? value) =>
      value is String && RegExp(r'^[A-Za-z0-9_-]{1,128}$').hasMatch(value)
          ? value
          : null;

  bool get removesChannel => kind == 'channel_removed' && channelId != null;
  bool get opensChannel => kind == 'channel_added' && channelId != null;
  String get inboxId => 'notice:$id';

  static ContentNotice? parse(Map<String, dynamic> data) {
    if (data['schemaVersion'] != 1 && data['schemaVersion'] != '1') return null;
    final id = data['noticeId'] ?? data['id'];
    final kind = data['kind'];
    final title = data['title'];
    final body = data['body'];
    final date = DateTime.tryParse(data['publishedAt']?.toString() ?? '');
    if (id is! String || id.trim().isEmpty || id.length > 256 ||
        kind is! String || title is! String || title.trim().isEmpty ||
        body is! String || date == null) {
      return null;
    }
    return ContentNotice(
      id: id,
      kind: kind,
      title: title,
      body: body,
      publishedAt: date,
      channelId: validChannelId(data['channelId']),
      article: kind == 'article_added' ? ArticleNoticeTarget.parse(data) : null,
      channelName: data['channelName'] is String ? data['channelName'] as String : null,
    );
  }

  Map<String, dynamic> toJson() => {
    'schemaVersion': 1,
    'type': 'content_notice',
    'noticeId': id,
    'kind': kind,
    'title': title,
    'body': body,
    'channelId': channelId,
    'channelName': channelName,
    if (article case final target?) ...{
      'articleId': target.id,
      'language': target.language,
      if (target.revision != null) 'revision': target.revision,
    },
    'publishedAt': publishedAt.toUtc().toIso8601String(),
  };
}
