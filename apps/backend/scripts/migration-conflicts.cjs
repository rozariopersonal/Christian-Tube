const quote = value => '"' + value.replace(/"/g, '""') + '"';
const preferenceFields = [
  'languages', 'videoChannelIds', 'shortsChannelIds', 'primaryBibleVersionId',
  'bibleVersionIds', 'themeMode', 'accentColor', 'defaultPage', 'dailyReminderEnabled',
  'dailyReminderTime', 'lockScreenWordFeedEnabled', 'lockScreenRefreshIntervalMinutes',
  'hasCompletedOnboarding',
];

function preferenceConflict(fields) {
  const prefs = preferenceFields.filter(f => fields.includes(f));
  const stamp = (alias, field) =>
    '(CASE WHEN jsonb_typeof(' + alias + '."fieldTimestamps" -> \'' + field +
    '\') = \'number\' THEN (' + alias + '."fieldTimestamps" ->> \'' + field +
    '\')::numeric ELSE extract(epoch from ' + alias + '."updatedAt") * 1000 END)';
  const newer = field => stamp('EXCLUDED', field) + ' > ' + stamp('dst', field);
  const updates = prefs.map(f => quote(f) + ' = CASE WHEN ' + newer(f) +
    ' THEN EXCLUDED.' + quote(f) + ' ELSE dst.' + quote(f) + ' END');
  const timestamps = prefs.map(f => "'" + f + "', GREATEST(" + stamp('EXCLUDED', f) + ', ' + stamp('dst', f) + ')');
  updates.push('"fieldTimestamps" = COALESCE(dst."fieldTimestamps", \'{}\'::jsonb) || jsonb_build_object(' + timestamps.join(', ') + ')');
  updates.push('"updatedAt" = GREATEST(dst."updatedAt", EXCLUDED."updatedAt")');
  const changed = prefs.map(newer).join(' OR ') || 'false';
  return ' ON CONFLICT ("userId") DO UPDATE SET ' + updates.join(', ') + ' WHERE ' + changed;
}

function microfeedCountersSql() {
  return 'UPDATE "MicroFeedItem" dst SET "likesCount" = GREATEST(dst."likesCount", x.likes), ' +
    '"sharesCount" = GREATEST(dst."sharesCount", x.shares) FROM (' +
    'SELECT engine, "referenceLabel", translation, max("likesCount") AS likes, max("sharesCount") AS shares ' +
    'FROM jsonb_populate_recordset(NULL::"MicroFeedItem", $1::jsonb) ' +
    'GROUP BY engine, "referenceLabel", translation) x WHERE dst.engine = x.engine ' +
    'AND dst."referenceLabel" = x."referenceLabel" AND dst.translation = x.translation ' +
    'AND (dst."likesCount" < x.likes OR dst."sharesCount" < x.shares)';
}

module.exports = { preferenceConflict, microfeedCountersSql };
