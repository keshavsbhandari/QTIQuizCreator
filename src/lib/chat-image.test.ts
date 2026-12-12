import { cleanSvg, DRAG_TYPE, mayBeImage, readDrop, sniffImageType, svgIn, svgTitle } from './chat-image';
import { buildImagePrompt } from './prompt';

it('finds an SVG in a code block, and nothing else', () => {
  expect(svgIn('<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"></svg>\n')).toBe('<svg viewBox="0 0 1 1"></svg>');
  expect(svgIn('<div><svg></svg></div>')).toBeNull();
  expect(svgIn('{"title": "quiz"}')).toBeNull();
});

it('cleans an SVG: no scripts, handlers or outside links; a namespace and a size', () => {
  const svg = cleanSvg('<svg viewBox="0 0 640 320" onclick="x()"><script>alert(1)</script><a href="https://evil.test"><text>t</text></a><use href="#dot"/><foreignObject><div/></foreignObject></svg>');
  expect(svg).toBe('<svg width="640" height="320" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320"><a><text>t</text></a><use href="#dot"/></svg>');
  expect(cleanSvg('<svg xmlns="http://www.w3.org/2000/svg" width="10"></svg>')).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="10"></svg>');
  expect(svgTitle('<svg><title>A &amp; B</title></svg>')).toBe('A & B');
});

it('knows a picture by its first bytes', () => {
  expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe('image/png');
  expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  expect(sniffImageType(new TextEncoder().encode('<svg xmlns="x"></svg>'))).toBe('image/svg+xml');
  expect(sniffImageType(new TextEncoder().encode('<html>'))).toBeNull();
});

it('asks for a picture or a diagram with the question for context, ending where the teacher writes', () => {
  const quiz = { title: 'Physics', description: '', questions: [{ question: 'Which way does the ball go?', options: [['Left', '*', ''], ['Right', '', '']] as [string, string, string][] }] };
  const picture = buildImagePrompt(quiz, 0, 'picture');
  expect(picture).toContain('Which way does the ball go?');
  expect(picture).toContain('- Left\n- Right');
  expect(picture).toContain('without giving away the answer');
  expect(picture.endsWith('What the picture should show: ')).toBe(true);
  const diagram = buildImagePrompt(quiz, 0, 'diagram');
  expect(diagram).toContain('```svg code block');
  expect(diagram.endsWith('What the diagram should show: ')).toBe(true);
});

describe('readDrop', () => {
  const drop = (data: Record<string, string>, files: File[] = []) => ({
    types: [...Object.keys(data), ...(files.length ? ['Files'] : [])],
    getData: (type: string) => data[type] ?? '',
    files,
  });

  it('takes what a chat page put in the drag, checked', () => {
    expect(readDrop(drop({ [DRAG_TYPE]: JSON.stringify({ svg: '<svg viewBox="0 0 1 1"></svg>', site: 'Gemini' }) }))).toEqual({ svg: '<svg viewBox="0 0 1 1"></svg>', site: 'Gemini' });
    expect(readDrop(drop({ [DRAG_TYPE]: JSON.stringify({ data: 'data:image/png;base64,AA', url: 'https://x.oaiusercontent.com/a.png' }) })))
      .toEqual({ data: 'data:image/png;base64,AA', url: 'https://x.oaiusercontent.com/a.png' });
    // Anything else in it is left out: no scripts' addresses, no other kinds of data.
    expect(readDrop(drop({ [DRAG_TYPE]: JSON.stringify({ data: 'data:text/html,x', url: 'javascript:alert(1)' }) }))).toBeNull();
  });

  it('takes a file, SVG code, or a picture dragged from any page', () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    expect(readDrop(drop({}, [file]))).toEqual({ file });
    expect(readDrop(drop({ 'text/plain': '  <svg viewBox="0 0 2 2"><title>t</title></svg>\n' }))).toEqual({ svg: '<svg viewBox="0 0 2 2"><title>t</title></svg>' });
    expect(readDrop(drop({ 'text/html': '<meta charset="utf-8"><img src="https://lh3.googleusercontent.com/p?a=1&amp;b=2" alt="">', 'text/uri-list': 'https://gemini.google.com/' })))
      .toEqual({ url: 'https://lh3.googleusercontent.com/p?a=1&b=2' });
    expect(readDrop(drop({ 'text/uri-list': '# comment\nhttps://files.oaiusercontent.com/f.webp' }))).toEqual({ url: 'https://files.oaiusercontent.com/f.webp' });
    expect(readDrop(drop({ 'text/plain': 'just some words' }))).toBeNull();
    expect(readDrop(drop({ 'text/uri-list': 'http://insecure.test/a.png' }))).toBeNull();
    // A page's own picture: the chat page beside the app reads it.
    expect(readDrop(drop({ 'text/uri-list': 'blob:https://gemini.google.com/5f1c' }))).toEqual({ url: 'blob:https://gemini.google.com/5f1c' });
  });

  it('knows, while dragging, which drags may hold a picture', () => {
    expect(mayBeImage(['Files'])).toBe(true);
    expect(mayBeImage([DRAG_TYPE])).toBe(true);
    expect(mayBeImage([])).toBe(false);
  });
});
