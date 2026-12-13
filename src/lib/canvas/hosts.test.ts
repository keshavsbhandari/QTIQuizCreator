import { afterEach, describe, expect, it, vi } from 'vitest';
import { canvasHost, canvasOrigins, EDU_ORIGIN, originOf, startInOpenTabs } from './hosts';

describe('where the Canvas scripts run', () => {
  it('reads a school address, and leaves instructure.com (which works by itself) out', () => {
    expect(canvasHost('https://canvas.txstate.edu/courses/1')).toBe('canvas.txstate.edu');
    expect(canvasHost(' Canvas.Example.EDU ')).toBe('canvas.example.edu');
    expect(canvasHost('school.instructure.com')).toBeNull();
    expect(canvasHost('not an address')).toBeNull();
  });

  it('runs on each added address and on every .edu, only where Chrome allows it', async () => {
    const allowed = (origins: string[]) => async (origin: string) => origins.includes(origin);
    const hosts = ['canvas.txstate.edu', 'canvas.ox.ac.uk'];
    expect(await canvasOrigins(hosts, allowed([]))).toEqual([]);
    expect(await canvasOrigins(hosts, allowed([EDU_ORIGIN]))).toEqual([EDU_ORIGIN]);
    expect(await canvasOrigins(hosts, allowed([originOf('canvas.ox.ac.uk'), EDU_ORIGIN]))).toEqual(['https://canvas.ox.ac.uk/*', EDU_ORIGIN]);
    expect(await canvasOrigins([], allowed([EDU_ORIGIN]))).toEqual([EDU_ORIGIN]);
    // Chrome matches a * only at the start of an address: canvas.*.edu cannot be asked for.
    expect(EDU_ORIGIN).toBe('https://*.edu/*');
  });
});

describe('turned on, it starts in Canvas tabs already open', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('runs the bridge, then the Canvas script, in every frame of each open tab there', async () => {
    const runs: string[] = [];
    const query = vi.fn(async () => [
      { id: 1, url: 'https://canvas.school.edu/courses/1/quizzes/2/take' },
      { id: 2, discarded: true },
      { id: 3, url: 'https://canvas.school.edu/error' },
      { id: 4, url: 'https://www.school.edu/' },
    ]);
    const executeScript = vi.fn(async ({ target, files, world }: { target: { tabId: number; allFrames: boolean }; files: string[]; world?: string }) => {
      if (target.tabId === 3) throw new Error('Cannot access an error page');
      runs.push(`${target.tabId}${target.allFrames ? ' all frames' : ''}: ${files[0]}${world === 'MAIN' ? ' (page)' : ''}`);
    });
    vi.stubGlobal('chrome', { tabs: { query }, scripting: { executeScript } });
    // Tab 4 is not Canvas: the script itself checks that and leaves it alone.
    expect(await startInOpenTabs([EDU_ORIGIN])).toBe(2);
    expect(query).toHaveBeenCalledWith({ url: [EDU_ORIGIN] });
    expect(runs).toEqual([
      '1 all frames: content-scripts/canvas-bridge.js (page)',
      '1 all frames: content-scripts/canvas.js',
      '4 all frames: content-scripts/canvas-bridge.js (page)',
      '4 all frames: content-scripts/canvas.js',
    ]);
  });

  it('with nothing allowed, looks at no tabs', async () => {
    const query = vi.fn();
    vi.stubGlobal('chrome', { tabs: { query }, scripting: {} });
    expect(await startInOpenTabs([])).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });
});
