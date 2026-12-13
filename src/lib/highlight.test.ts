import { highlightCode } from './highlight';

const detect = (code: string) => highlightCode(code, 'auto').language;

it('detects common teaching languages', () => {
  expect(detect('import java.util.ArrayList;\npublic class Hi {\n  public static void main(String[] args) {\n    System.out.println(1);\n  }\n}')).toBe('java');
  expect(detect('using System;\nclass P { static void Main() { Console.WriteLine("hi"); } }')).toBe('csharp');
  expect(detect('#include <iostream>\nint main() { std::cout << 1; }')).toBe('cpp');
  expect(detect('def average(numbers):\n    return sum(numbers) / len(numbers)')).toBe('python');
  expect(detect('SELECT name FROM students WHERE gpa > 3.5;')).toBe('sql');
  expect(detect('interface User { name: string }\nfunction greet(u: User): string { return u.name; }')).toBe('typescript');
});

it('uses the named language, including aliases', () => {
  expect(highlightCode('x = 1', 'py').language).toBe('py');
  expect(highlightCode('int x;', 'c++').html).toContain('hljs-type');
});

it('escapes code it cannot highlight', () => {
  expect(highlightCode('<b>', 'not-a-language').html).not.toContain('<b>');
  expect(highlightCode('', 'auto')).toEqual({ html: '', language: 'plaintext' });
});

it('does not mistake C# lambdas or Java for JavaScript', () => {
  expect(detect('const xs = [1, 2, 3];\nconsole.log(xs.map(x => x * 2));')).toBe('javascript');
  expect(detect('using System.Linq;\nvar evens = nums.Where(n => n % 2 == 0);')).toBe('csharp');
});
