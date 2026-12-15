"""Timestamp-preserving transcript chunking for sermon RAG."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Sentence:
    start: float
    end: float
    text: str


@dataclass(frozen=True)
class TranscriptChunk:
    seq: int
    start: float
    end: float
    word_count: int
    sentence_start: int
    sentence_end: int
    display_text: str
    embedding_text: str
    scripture_refs: tuple[str, ...]
    text_hash: str


_CLOCK = r"(?:\d{1,3}:)?\d{1,2}:\d{2}(?:\.\d+)?"
_TRANSCRIPT_LINE = re.compile(
    rf"^\[(?P<start>{_CLOCK})(?:\s*->\s*(?P<end_arrow>{_CLOCK})|\s+(?P<end>{_CLOCK}))?\]\s*(?P<text>.*)$"
)
_WORD = re.compile(r"[\w]+(?:[’'-][\w]+)*", re.UNICODE)


def parse_clock(raw: str) -> float:
    """Parse MM:SS, HH:MM:SS, and their fractional-second variants."""
    parts = raw.split(":")
    if len(parts) not in (2, 3):
        raise ValueError(f"Unsupported transcript timestamp: {raw!r}")
    values = [float(part) for part in parts]
    total = 0.0
    for value in values:
        total = total * 60 + value
    return total


def parse_transcript(transcript: str) -> list[Sentence]:
    """Read timestamped sentence lines, including the legacy whole-second form."""
    parsed: list[Sentence] = []
    for raw_line in transcript.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        match = _TRANSCRIPT_LINE.match(line)
        if not match:
            continue
        text = match.group("text").strip()
        if not text:
            continue
        start = parse_clock(match.group("start"))
        end_raw = match.group("end_arrow") or match.group("end")
        end = parse_clock(end_raw) if end_raw else start
        if end < start:
            continue
        parsed.append(Sentence(start, end, text))

    parsed.sort(key=lambda sentence: (sentence.start, sentence.end))
    normalized: list[Sentence] = []
    for index, sentence in enumerate(parsed):
        end = sentence.end
        if end <= sentence.start:
            next_start = parsed[index + 1].start if index + 1 < len(parsed) else sentence.start + 2.5
            end = max(sentence.start, next_start)
        normalized.append(Sentence(sentence.start, end, sentence.text))
    return normalized


def word_count(text: str) -> int:
    return len(_WORD.findall(text or ""))


_NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
    "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80,
    "ninety": 90, "hundred": 100, "and": 0,
}
_NUMBER_TOKEN = r"(?:\d{1,3}|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|and)"
_NUMBER_PHRASE = rf"(?:{_NUMBER_TOKEN})(?:[\s-]+{_NUMBER_TOKEN}){{0,3}}"


def _spoken_number(raw: str) -> int | None:
    value = raw.strip().lower().replace("-", " ")
    if value.isdigit():
        return int(value)
    total = 0
    current = 0
    for token in value.split():
        if token == "and":
            continue
        if token.isdigit():
            current += int(token)
        elif token == "hundred":
            current = max(1, current) * 100
        elif token in _NUMBER_WORDS:
            current += _NUMBER_WORDS[token]
        else:
            return None
    total += current
    return total if 0 < total < 200 else None


_BOOKS = [
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges",
    "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles",
    "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job", "Psalms", "Proverbs",
    "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah", "Lamentations",
    "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah",
    "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew",
    "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians",
    "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians",
    "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon", "Hebrews",
    "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
]


def _book_aliases() -> dict[str, str]:
    aliases: dict[str, str] = {}
    ordinal = {"1": "first", "2": "second", "3": "third"}
    for book in _BOOKS:
        aliases[book] = book
        if book == "Psalms":
            aliases["Psalm"] = book
        if book == "Song of Solomon":
            aliases["Song of Songs"] = book
        prefix, separator, rest = book.partition(" ")
        if separator and prefix in ordinal:
            aliases[f"{ordinal[prefix]} {rest}"] = book
            aliases[f"{prefix} {rest}"] = book
            aliases[f"{('one', 'two', 'three')[int(prefix) - 1]} {rest}"] = book
    return aliases


_BOOK_ALIAS_MAP = {alias.casefold(): book for alias, book in _book_aliases().items()}
_BOOK_PATTERN = "|".join(
    re.escape(alias).replace(r"\ ", r"\s+")
    for alias in sorted(_BOOK_ALIAS_MAP, key=len, reverse=True)
)
_BOOK_WITH_DIGIT_REF = re.compile(
    rf"\b(?P<book>{_BOOK_PATTERN})\s+(?P<chapter>\d{{1,3}})\s*:\s*(?P<verse>\d{{1,3}})\b",
    re.IGNORECASE,
)
_SPOKEN_REF = re.compile(
    rf"\b(?P<book>{_BOOK_PATTERN})\s+(?:chapter\s+)?(?P<chapter>{_NUMBER_PHRASE})"
    rf"(?:\s+verses?\s+(?P<verse>{_NUMBER_PHRASE}))?\b",
    re.IGNORECASE,
)


def extract_bible_references(text: str) -> tuple[str, ...]:
    """Return only confidently parsed book/chapter[/verse] references."""
    found: set[str] = set()
    for match in _BOOK_WITH_DIGIT_REF.finditer(text or ""):
        book = _BOOK_ALIAS_MAP[match.group("book").casefold()]
        found.add(f"{book} {int(match.group('chapter'))}:{int(match.group('verse'))}")
    for match in _SPOKEN_REF.finditer(text or ""):
        book_key = match.group("book").casefold()
        book = _BOOK_ALIAS_MAP.get(book_key)
        if not book:
            continue
        chapter = _spoken_number(match.group("chapter"))
        verse = _spoken_number(match.group("verse")) if match.group("verse") else None
        if chapter is None or chapter == 0 or (verse is not None and verse == 0):
            continue
        found.add(f"{book} {chapter}:{verse}" if verse is not None else f"{book} {chapter}")
    return tuple(sorted(found))


def _refs_suffix(references: tuple[str, ...]) -> str:
    return f"\nNormalized Bible references: {'; '.join(references)}" if references else ""


def _make_chunk(
    sentences: list[Sentence], start: int, end: int, seq: int,
    video_title: str, speaker_name: str | None,
) -> TranscriptChunk:
    selected = sentences[start:end]
    display = " ".join(sentence.text.strip() for sentence in selected if sentence.text.strip())
    references = tuple(sorted({ref for sentence in selected for ref in extract_bible_references(sentence.text)}))
    header = [f"Sermon: {video_title.strip()}" if video_title.strip() else "Sermon"]
    if speaker_name and speaker_name.strip():
        header.append(f"Speaker: {speaker_name.strip()}")
    embedding_text = " | ".join(header) + "\n" + display + _refs_suffix(references)
    digest = hashlib.sha256(embedding_text.encode("utf-8")).hexdigest()
    return TranscriptChunk(
        seq=seq,
        start=selected[0].start,
        end=selected[-1].end,
        word_count=word_count(display),
        sentence_start=start,
        sentence_end=end,
        display_text=display,
        embedding_text=embedding_text,
        scripture_refs=references,
        text_hash=digest,
    )


def _find_window_end(
    sentences: list[Sentence], start: int, min_words: int, target_words: int,
    max_words: int, pause_seconds: float,
) -> int:
    count = 0
    candidates: list[tuple[int, int]] = []
    previous_valid_end: int | None = None
    index = start
    while index < len(sentences):
        count += word_count(sentences[index].text)
        index += 1
        if count >= min_words and count <= max_words:
            candidates.append((index, count))
            if index < len(sentences):
                gap = sentences[index].start - sentences[index - 1].end
                if gap > pause_seconds:
                    return index
            previous_valid_end = index
        if count > max_words:
            break

    if candidates:
        return min(candidates, key=lambda item: abs(item[1] - target_words))[0]
    if previous_valid_end is not None:
        return previous_valid_end
    # One or more unusually long sentences can exceed the nominal maximum.
    # Keep them intact rather than splitting a sentence or emitting no progress.
    return max(start + 1, index)


def build_chunks(
    sentences: list[Sentence],
    video_title: str = "",
    speaker_name: str | None = None,
    min_words: int = 220,
    target_words: int = 240,
    max_words: int = 260,
    overlap_sentences: int = 2,
    pause_seconds: float = 1.2,
) -> list[TranscriptChunk]:
    if not sentences:
        return []
    if min_words < 1 or not (min_words <= target_words <= max_words):
        raise ValueError("Expected 1 <= min_words <= target_words <= max_words")

    spans: list[tuple[int, int]] = []
    cursor = 0
    while cursor < len(sentences):
        start = max(0, cursor - overlap_sentences) if spans else 0
        end = _find_window_end(
            sentences, start, min_words, target_words, max_words, pause_seconds
        )
        end = min(len(sentences), max(cursor + 1, end))
        spans.append((start, end))
        cursor = end

    if len(spans) > 1:
        prev_start, prev_end = spans[-2]
        tail_start = spans[-1][0]
        unique_tail_words = sum(word_count(sentence.text) for sentence in sentences[max(prev_end, tail_start):])
        if unique_tail_words < 30:
            spans[-2] = (prev_start, len(sentences))
            spans.pop()

    return [
        _make_chunk(sentences, start, end, seq, video_title, speaker_name)
        for seq, (start, end) in enumerate(spans)
    ]


def chunk_id(video_id: str, seq: int) -> str:
    return f"{video_id}:{seq:06d}"
