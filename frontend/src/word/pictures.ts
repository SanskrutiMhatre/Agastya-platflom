// The project's pictures, for the symbols and figures of the word-processor view.

import { graphicsApi } from '../api';
import type { SymbolHost, SymbolPicture } from '../lib/symbols';

export function pictureHost(projectId: string): SymbolHost & { url(src: string): string } {
  const url = (src: string) => graphicsApi.url(projectId, src.split('/').pop() ?? src);
  const of = (g: { name: string; dir: string }): SymbolPicture => ({ src: `${g.dir === 'csdb' ? 'csdb' : 'Media'}/${g.name}`, name: g.name, url: url(g.name) });
  return {
    url,
    graphics: async () => (await graphicsApi.list(projectId)).map(of),
    uploadGraphic: async (file) => {
      const out = await graphicsApi.upload(projectId, [file], 'symbol');
      const g = out.graphics.find((x) => x.name === out.added[0]);
      if (!g) throw new Error('The picture was not stored.');
      return of(g);
    },
  };
}
