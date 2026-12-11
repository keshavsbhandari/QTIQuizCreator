import { describe, expect, it } from 'vitest';
import { canvasHost, canvasOrigins, EDU_ORIGIN, originOf } from './hosts';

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
