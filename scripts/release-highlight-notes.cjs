function formatReleaseHighlights(history, tag) {
  const version = String(tag).replace(/^v/i, '').split('+')[0];
  if (!history || history.currentVersion !== version || !Array.isArray(history.releases)) return null;
  const release = history.releases.find((entry) => entry.version === version);
  if (!release || !Array.isArray(release.items)) return null;
  if (!release.items.length) return '#### Improvements\n- Minor improvements and maintenance.';
  const groups = [
    ['New', ['new']],
    ['Resolved', ['critical_fix', 'fix']],
    ['Improved', ['improved']],
  ];
  return groups.map(([label, badges]) => {
    const items = release.items.filter((item) => badges.includes(item.badge));
    return items.length
      ? '#### ' + label + '\n' + items.map((item) =>
          '- **' + item.title + '**' + (item.summary ? ' — ' + item.summary : '')
        ).join('\n')
      : '';
  }).filter(Boolean).join('\n\n');
}

module.exports = { formatReleaseHighlights };
