class SermonMoment {
  final String chunkId;
  final String videoId;
  final String title;
  final String channelName;
  final String quote;
  final int startSeconds;
  final int endSeconds;
  final double score;

  const SermonMoment({
    required this.chunkId,
    required this.videoId,
    required this.title,
    required this.channelName,
    required this.quote,
    required this.startSeconds,
    required this.endSeconds,
    required this.score,
  });

  factory SermonMoment.fromJson(Map<String, dynamic> json) {
    final rawMetadata = json['metadata'];
    final metadata = rawMetadata is Map
        ? Map<String, dynamic>.from(rawMetadata)
        : json;
    String value(String camel, [String? snake]) =>
        (metadata[camel] ?? (snake == null ? null : metadata[snake]) ?? '')
            .toString();
    int number(String camel, [String? snake]) {
      final raw = metadata[camel] ?? (snake == null ? null : metadata[snake]);
      return raw is num
          ? raw.round()
          : int.tryParse(raw?.toString() ?? '') ?? 0;
    }

    final data = (json['data'] ?? '').toString();
    return SermonMoment(
      chunkId: (json['id'] ?? '').toString(),
      videoId: value('videoId', 'video_id'),
      title: value('videoTitle', 'video_title').isNotEmpty
          ? value('videoTitle', 'video_title')
          : value('title'),
      channelName: value('channelName', 'channel_name').isNotEmpty
          ? value('channelName', 'channel_name')
          : value('speakerName', 'speaker_name').isNotEmpty
              ? value('speakerName', 'speaker_name')
              : value('channelId', 'channel_id'),
      quote: value('displayText', 'display_text').isNotEmpty
          ? value('displayText', 'display_text')
          : data,
      startSeconds: number('startSeconds', 'start_seconds'),
      endSeconds: number('endSeconds', 'end_seconds'),
      score: ((json['score'] ?? 0) as num).toDouble(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': chunkId,
        'videoId': videoId,
        'videoTitle': title,
        'channelName': channelName,
        'displayText': quote,
        'startSeconds': startSeconds,
        'endSeconds': endSeconds,
        'score': score,
      };

  String get timestamp {
    final minutes = startSeconds ~/ 60;
    final seconds = startSeconds % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }
}
