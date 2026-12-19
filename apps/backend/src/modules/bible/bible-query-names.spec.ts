import { biblicalNameHint } from './bible-query-names';

describe('biblicalNameHint', () => {
  it.each(['zacheus repentance', 'Zaccheus repents', 'Zacchaeus'])(
    'supplies the canonical spelling for %s',
    (query) => expect(biblicalNameHint(query)).toBe('Recognized biblical name spelling: Zacchaeus.'),
  );

  it('leaves unrelated words and partial matches alone', () => {
    expect(biblicalNameHint('zacheuslike repentance')).toBeNull();
    expect(biblicalNameHint('Judas dying')).toBeNull();
  });
});
