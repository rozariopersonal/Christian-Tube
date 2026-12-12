import unittest

from chunker import Sentence, build_chunks, extract_bible_references, parse_transcript


class TranscriptChunkerTests(unittest.TestCase):
    def test_parses_fractional_and_hour_timestamps(self):
        parsed = parse_transcript(
            "[00:01.25 00:02.75] First sentence.\n[1:00:02.00 1:00:04.50] Second sentence."
        )
        self.assertEqual([(item.start, item.end) for item in parsed], [(1.25, 2.75), (3602.0, 3604.5)])

    def test_spoken_scripture_references_normalize(self):
        refs = extract_bible_references(
            "Read John chapter three verse sixteen and first Corinthians thirteen."
        )
        self.assertEqual(set(refs), {"John 3:16", "1 Corinthians 13"})

    def test_builds_bounded_chunks_with_two_sentence_overlap_and_metadata(self):
        sentences = [
            Sentence(index * 4.0, index * 4.0 + 3.0, f"Sentence {index} has ten words in this short example for chunk sizing.")
            for index in range(60)
        ]
        chunks = build_chunks(sentences, "A Sermon", "Pastor")
        self.assertGreaterEqual(len(chunks), 2)
        self.assertTrue(all(220 <= chunk.word_count <= 260 for chunk in chunks[:-1]))
        self.assertEqual(chunks[0].sentence_end - chunks[1].sentence_start, 2)
        self.assertTrue(chunks[0].embedding_text.startswith("Sermon: A Sermon | Speaker: Pastor\n"))
        self.assertEqual(chunks[0].start, sentences[chunks[0].sentence_start].start)

    def test_short_tail_merges_into_previous_chunk(self):
        sentences = [Sentence(i * 3.0, i * 3.0 + 2.0, "A meaningful sentence with several words for this test.") for i in range(29)]
        chunks = build_chunks(sentences)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0].sentence_end, len(sentences))

    def test_keeps_a_single_oversized_sentence_intact(self):
        sentence = Sentence(0, 30, "word " * 300)
        chunks = build_chunks([sentence])
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0].word_count, 300)


if __name__ == "__main__":
    unittest.main()
