/** Keep table-of-contents entries in reading order and omit navigation markers. */
function orderedMilestones(milestones) {
  const result = [];
  let previous = -1;
  for (const milestone of milestones) {
    if (/^start of content$/i.test(milestone.title.trim()) || milestone.spineIndex <= previous) continue;
    result.push(milestone);
    previous = milestone.spineIndex;
  }
  return result;
}

/** Measure how much of a candidate chapter already appears verbatim earlier. */
function repeatedChapterRatio(previous, candidate) {
  const known = new Set(previous.map(row => row.text));
  const long = candidate.filter(row => row.text.length > 80);
  const total = long.reduce((sum, row) => sum + row.text.length, 0);
  const repeated = long.reduce((sum, row) => sum + (known.has(row.text) ? row.text.length : 0), 0);
  return total ? repeated / total : 0;
}

/** A repeated adjacent chapter must have the same title and every line. */
function duplicateChapter(first, second) {
  const title = value => value.normalize('NFC').trim().toLowerCase();
  return title(first.title) === title(second.title) && first.lines.length > 0
    && first.lines.length === second.lines.length
    && first.lines.every((line, index) => line.text === second.lines[index].text
      && line.contentType === second.lines[index].contentType);
}

module.exports = { orderedMilestones, repeatedChapterRatio, duplicateChapter };
