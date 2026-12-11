import { cleanSvg, sniffImageType, svgIn, svgTitle } from './chat-image';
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
