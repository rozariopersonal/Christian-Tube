/** Strip the publisher's recognizable site footer from the final chapter. */
function stripSiteFooter(lines) {
  const kind = line => line.contentType || line.type;
  const share = lines.findIndex(line => kind(line) === 'h3' && line.text === 'Share');
  if (share < 0) return lines;
  const church = lines.findIndex((line, index) => index > share && index <= share + 10
    && kind(line) === 'h3' && line.text === 'CHRISTIAN FELLOWSHIP CHURCH');
  return church < 0 ? lines : lines.slice(0, share);
}

/** The two numbered booklets are published as a single HTML page. */
function splitNumberedBooklet(lines) {
  const groups = [{ title: 'Introduction', lines: [] }];
  let number = 0;
  for (const line of lines) {
    const match = line.text.match(/^([0-9]{1,2})\./);
    if (match) {
      const next = Number(match[1]);
      if (next !== number + 1 || next > 50) throw new Error('Unexpected booklet numbering');
      number = next;
      const title = line.text.replace(/\[ref:[^|\]]+\|([^\]]+)\]/g, '$1').slice(0, 120);
      groups.push({ title, lines: [] });
    }
    const cleaned = !number && line.contentType === 'chapter_header'
      ? { ...line, text: line.text.replace(/^Chapter 0 /, '') } : line;
    groups.at(-1).lines.push(cleaned);
  }
  if (number !== 50 || !groups[0].lines.length) throw new Error('Incomplete numbered booklet');
  return groups;
}

const NUMBERED_BOOKLETS = new Set(['fifty_marks_of_phariseesbooklet', 'fifty_marks_of_godly_men_booklet']);
module.exports = { stripSiteFooter, splitNumberedBooklet, NUMBERED_BOOKLETS };
