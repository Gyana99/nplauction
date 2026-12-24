/** `mobile` left out: no mobile number column. */
export interface PlayerPdfRow { name: string; mobile?: string; type: string; photoUrl: string | null }
export interface PlayerPdfGroup { name: string; color: string; rows: PlayerPdfRow[] }
export interface PlayerPdfInfo { title: string; brand: string; fileName: string }

/** The part of the table plugin's cell data used here (its own types do not resolve in this project). */
interface DrawnCell { section: string; column: { index: number }; row: { index: number }; cell: { x: number; y: number; height: number } }

const PHOTO_MM = 16;

/** Square, compressed copy of a photo (a phone photo of several MB would make the PDF huge); null when it cannot be read. */
async function thumbnail(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    // 'reload': the copy cached by the page's <img> may lack the header that lets a script read it.
    const res = await fetch(url, { cache: 'reload' });
    if (!res.ok) return null;
    const img = await createImageBitmap(await res.blob());
    const side = Math.min(img.width, img.height), px = 240;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, px, px);
    // Portrait photos are cut near the top, where the face is.
    g.drawImage(img, (img.width - side) / 2, (img.height - side) * 0.2, side, side, 0, 0, px, px);
    img.close();
    return c.toDataURL('image/jpeg', 0.82);
  } catch { return null; }
}

/** All photos in order, a few at a time. */
async function thumbnails(rows: PlayerPdfRow[]): Promise<(string | null)[]> {
  const out: (string | null)[] = [];
  for (let i = 0; i < rows.length; i += 6) out.push(...await Promise.all(rows.slice(i, i + 6).map((r) => thumbnail(r.photoUrl))));
  return out;
}

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** A4 list: photo, name, mobile number (if given) and type. The PDF library is only loaded when it is needed. */
export async function buildPlayersPdf(rows: PlayerPdfRow[], info: PlayerPdfInfo) {
  return build([{ name: '', color: '', rows }], info);
}

/** The same list with a heading and an own table for every category. */
export async function buildCategoryPdf(groups: PlayerPdfGroup[], info: PlayerPdfInfo) {
  return build(groups, info);
}

async function build(groups: PlayerPdfGroup[], info: PlayerPdfInfo) {
  const rows = groups.flatMap((g) => g.rows);
  const [{ default: jsPDF }, { default: plugin }, photos] = await Promise.all([import('jspdf'), import('jspdf-autotable'), thumbnails(rows)]);
  // The table plugin is CommonJS: the production build puts its function one level deeper than the tests do.
  const autoTable = plugin.default ?? plugin;
  const doc = new jsPDF('p', 'mm', 'a4');
  doc.setFontSize(16);
  doc.text(info.title, 14, 16);
  doc.setFontSize(9);
  doc.text(`${info.brand} · ${rows.length} player${rows.length === 1 ? '' : 's'} · generated ${new Date().toLocaleString('en-IN')}`, 14, 22);
  let y = 27, first = 0;
  for (const g of groups) {
    if (g.name) {
      // The heading stays with the first players of its category.
      if (y > 297 - 16 - 45) { doc.addPage(); y = 16; }
      doc.setFillColor(g.color);
      doc.rect(14, y, 3, 8, 'F');
      doc.setFontSize(13);
      doc.setTextColor(18, 40, 77);
      doc.text(`${g.name} (${g.rows.length})`, 20, y + 4, { baseline: 'middle' });
      y += 10;
    }
    table(g.rows, photos.slice(first, first + g.rows.length), y);
    first += g.rows.length;
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  function table(rows: PlayerPdfRow[], photos: (string | null)[], startY: number): void {
    const mobile = rows.some((r) => r.mobile !== undefined);
    autoTable(doc, {
      startY,
      margin: { bottom: 16 },
      head: [['#', 'Photo', 'Name', ...(mobile ? ['Mobile no.'] : []), 'Type']],
      body: rows.map((r, i) => [i + 1, '', r.name, ...(mobile ? [r.mobile ?? ''] : []), r.type]),
      styles: { fontSize: 11, valign: 'middle', minCellHeight: PHOTO_MM + 4 },
      headStyles: { fillColor: [18, 40, 77], minCellHeight: 8 },
      columnStyles: { 0: { cellWidth: 12 }, 1: { cellWidth: PHOTO_MM + 6 }, ...(mobile ? { 3: { cellWidth: 34 }, 4: { cellWidth: 46 } } : { 3: { cellWidth: 56 } }) },
      rowPageBreak: 'avoid',
      didDrawCell: ({ section, column, row, cell }: DrawnCell) => {
        if (section !== 'body' || column.index !== 1) return;
        const x = cell.x + 2, y = cell.y + (cell.height - PHOTO_MM) / 2, photo = photos[row.index];
        if (photo) { doc.addImage(photo, 'JPEG', x, y, PHOTO_MM, PHOTO_MM); return; }
        doc.setFillColor(226, 232, 240);
        doc.rect(x, y, PHOTO_MM, PHOTO_MM, 'F');
        doc.setTextColor(18, 40, 77);
        doc.text(initials(rows[row.index].name), x + PHOTO_MM / 2, y + PHOTO_MM / 2, { align: 'center', baseline: 'middle' });
      },
    });
  }
  const pages = doc.getNumberOfPages();
  doc.setFontSize(9);
  doc.setTextColor(90);
  for (let n = 1; n <= pages; n++) { doc.setPage(n); doc.text(`Page ${n} of ${pages}`, 196, 290, { align: 'right' }); }
  return doc;
}

export async function downloadPlayersPdf(rows: PlayerPdfRow[], info: PlayerPdfInfo): Promise<void> {
  (await buildPlayersPdf(rows, info)).save(info.fileName);
}

export async function downloadCategoryPdf(groups: PlayerPdfGroup[], info: PlayerPdfInfo): Promise<void> {
  (await buildCategoryPdf(groups, info)).save(info.fileName);
}
