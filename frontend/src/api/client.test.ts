// Final verification: a 503 that the platform itself sends (BUSY: the database; FILE_BUSY: a file another program holds open, such as a
// virus scan) is the server answering. It reaches the caller as an ApiError with the server's message (the S1000D, JSS and JSG saves show
// that message) and does not raise "The server is not answering"; a bare 502/503/504 from something in between still does (WP-22).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, put, setConnectionHandler } from './client';

let seen: boolean[] = [];
const answer = (status: number, body: unknown, type = 'application/json') =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } })));

beforeEach(() => { seen = []; setConnectionHandler((ok) => { seen.push(ok); }); });
afterEach(() => { vi.unstubAllGlobals(); setConnectionHandler(() => undefined); });

describe('503 answers', () => {
  it('FILE_BUSY: the server answered; the save is refused with its message', async () => {
    const message = 'The file is in use by another program on the server (for example a virus scan), so it could not be saved just now. Nothing was changed; try again in a few seconds.';
    answer(503, { error: message, code: 'FILE_BUSY', retryAfter: 5 });
    const err = await put('/api/projects/p/dms/DMC-X.XML', { xml: '<x/>', baseHash: 'h' }).then(() => null, (e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(503);
    expect((err as ApiError).code).toBe('FILE_BUSY');
    expect((err as ApiError).message).toBe(message);
    expect(seen).toEqual([true]);
  });

  it('a proxy\'s bare 503 (no code of ours) still means the server is not answering', async () => {
    answer(503, '<html>Service Unavailable</html>', 'text/html');
    await expect(put('/api/x', {})).rejects.toBeInstanceOf(ApiError);
    expect(seen).toEqual([false]);
  });
});
