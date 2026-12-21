import { describe, expect, it } from 'vitest';
import { htmlTitle } from '../../src/server/jobs/processors/learning';

describe('htmlTitle', () => {
  it('prefers og:title, falls back to <title>, decodes entities', () => {
    expect(
      htmlTitle(
        Buffer.from(
          '<html><head><title>Ignored</title><meta property="og:title" content="Human eye"></head></html>',
        ),
      ),
    ).toBe('Human eye');
    expect(htmlTitle(Buffer.from('<title>\n Lens &amp; retina &#8211; notes </title>'))).toBe(
      'Lens & retina – notes',
    );
    expect(htmlTitle(Buffer.from('<p>no title</p>'))).toBeNull();
  });
});
