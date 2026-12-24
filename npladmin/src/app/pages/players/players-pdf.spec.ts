import { buildCategoryPdf, buildPlayersPdf } from './players-pdf';

describe('Players PDF', () => {
  const photo = () => { const c = document.createElement('canvas'); c.width = 30; c.height = 60; c.getContext('2d')!.fillRect(0, 0, 30, 60); return c.toDataURL('image/png'); };
  const row = (i: number, photoUrl: string | null) => ({ name: `Player ${i}`, mobile: `98765432${10 + i}`, type: 'Bowler', photoUrl });
  const info = { title: 'Players - In pool', brand: 'NPL 6', fileName: 'x.pdf' };

  it('PDF-01 has the photo, name, mobile number and type of every player', async () => {
    const out = (await buildPlayersPdf([row(1, photo()), row(2, null)], info)).output();
    for (const t of ['Players - In pool', 'Player 1', 'Player 2', '9876543211', '9876543212', 'Bowler', 'Mobile no.']) expect(out).toContain(t);
    expect(out.match(/\/Subtype \/Image/g)?.length).toBe(1);
  });

  it('PDF-03 by category: a heading per category, its players under it, no mobile numbers', async () => {
    const p = (i: number) => ({ name: `Player ${i}`, type: 'Batsman', photoUrl: i === 1 ? photo() : null });
    const doc = await buildCategoryPdf([{ name: 'Icon Players', color: '#e0a100', rows: [p(1), p(2)] }, { name: 'Bowlers', color: '#d93a3a', rows: Array.from({ length: 12 }, (_, i) => p(i + 3)) }], info);
    const out = doc.output();
    const at = ['Icon Players', 'Player 1)', 'Player 2)', 'Bowlers', 'Player 3)', 'Player 14)'].map((t) => out.indexOf(t));
    expect(at.every((n, i) => n > (at[i - 1] ?? 0))).toBeTrue();
    expect(out).not.toContain('Mobile no.');
    expect(out.match(/\/Subtype \/Image/g)?.length).toBe(1);
    expect(doc.getNumberOfPages()).toBe(2);
  });

  it('PDF-02 a photo that cannot be loaded does not stop the download, and long lists continue on new pages', async () => {
    const doc = await buildPlayersPdf(Array.from({ length: 30 }, (_, i) => row(i, 'data:image/png;base64,xx')), info);
    expect(doc.getNumberOfPages()).toBe(3);
    expect(doc.output()).toContain('Player 29');
  });
});
