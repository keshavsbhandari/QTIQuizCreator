import { formatRichText } from './richtext';

const stub = (code: string, language: string) => `[${language}|${code}]`;

it('escapes text, keeps line breaks and styles inline code', () => {
  const html = formatRichText('Is <b> & `a < b` true?\nYes', stub, 'python');
  expect(html).toBe('<p>Is &lt;b&gt; &amp; <code style="' +
    "font-family:Consolas,Menlo,Monaco,'Courier New',monospace;font-size:0.92em;background:#f1f1f4;color:#1a1a18;padding:1px 5px;border-radius:4px;" +
    '">a &lt; b</code> true?<br>Yes</p>');
});

it('hands fenced blocks to the code renderer with their language or the default', () => {
  expect(formatRichText('Before\n```java\nint x;\n```\nmiddle\n```\nprint(1)\n```', stub, 'python'))
    .toBe('<p>Before</p>[java|int x;]<p>middle</p>[python|print(1)]');
});
