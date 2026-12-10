import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/sermon_rag/services/sermon_rag_service.dart';

void main() {
  group('geminiTextDeltaFromSseLine', () {
    test('returns text only from model-output step deltas', () {
      expect(
        geminiTextDeltaFromSseLine(
          'data: {"event_type":"step.delta","delta":{"type":"text","text":"Hello"}}',
        ),
        'Hello',
      );
    });

    test('ignores thought, lifecycle, and done events', () {
      expect(
        geminiTextDeltaFromSseLine(
          'data: {"event_type":"step.delta","delta":{"type":"thought_summary","text":"hidden"}}',
        ),
        isNull,
      );
      expect(
        geminiTextDeltaFromSseLine(
          'data: {"event_type":"interaction.completed"}',
        ),
        isNull,
      );
      expect(geminiTextDeltaFromSseLine('data: [DONE]'), isNull);
    });

    test('ignores SSE comments and malformed event data safely', () {
      expect(geminiTextDeltaFromSseLine(': heartbeat'), isNull);
      expect(geminiTextDeltaFromSseLine('data: {bad json'), isNull);
      expect(geminiTextDeltaFromSseLine('data: {"delta":null}'), isNull);
    });
  });
}

