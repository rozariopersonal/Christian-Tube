import { decodeHtmlEntities } from './html-entities';

describe('decodeHtmlEntities', () => {
  it('decodes named and numeric entities from YouTube metadata', () => {
    expect(decodeHtmlEntities("Zac Poonen&#39;s Sermons &amp; Teaching")).toBe(
      "Zac Poonen's Sermons & Teaching",
    );
    expect(decodeHtmlEntities('&quot;Grace &amp; Truth&quot; &lt;2026&gt;')).toBe(
      '"Grace & Truth" <2026>',
    );
    expect(decodeHtmlEntities('It&#x27;s&#nbsp;live')).toBe("It's&#nbsp;live");
    expect(decodeHtmlEntities('It&#x27;s&nbsp;live')).toBe("It's live");
  });

  it('returns plain strings unchanged and leaves invalid numeric entities intact', () => {
    expect(decodeHtmlEntities('Plain Channel Title')).toBe('Plain Channel Title');
    expect(decodeHtmlEntities('')).toBe('');
    expect(decodeHtmlEntities('Keep &#0; and &#99999999;')).toBe(
      'Keep &#0; and &#99999999;',
    );
  });
});
