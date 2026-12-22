// Save a generated file from the franchise app.
// Android app (Capacitor): WebView downloads do not work, so the file is written with the Filesystem plugin and
// handed to the share sheet (Save to Files / Drive / WhatsApp …). Browser: a normal download.
type CapPlugins = {
  Filesystem?: { writeFile: (o: { path: string; data: string; directory: string; recursive?: boolean }) => Promise<{ uri: string }> }
  Share?: { share: (o: { title?: string; text?: string; files?: string[]; dialogTitle?: string }) => Promise<unknown> }
}
type Cap = { isNativePlatform?: () => boolean; Plugins?: CapPlugins }

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error ?? new Error('Could not read the file'))
    r.readAsDataURL(blob)
  })

/** Returns 'shared' (phone share sheet) or 'downloaded' (browser). */
export async function saveFile(name: string, blob: Blob): Promise<'shared' | 'downloaded'> {
  const cap = (globalThis as { Capacitor?: Cap }).Capacitor
  const fs = cap?.Plugins?.Filesystem
  if (cap?.isNativePlatform?.() && fs) {
    const { uri } = await fs.writeFile({ path: name, data: await toBase64(blob), directory: 'CACHE', recursive: true })
    await cap.Plugins?.Share?.share({ title: name, files: [uri], dialogTitle: 'Save or share the statement' })
    return 'shared'
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return 'downloaded'
}

/**
 * Minimal text PDF (A4, Helvetica, no external library): lines of text, automatic page breaks.
 * `bold` lines use Helvetica-Bold. Characters outside Latin-1 are replaced (₹ → Rs.).
 */
export function textPdf(lines: { text: string; bold?: boolean; size?: number; gap?: number }[]): Blob {
  const clean = (t: string) =>
    t
      .replace(/₹/g, 'Rs. ')
      .replace(/[–—]/g, '-')
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
  const W = 595
  const H = 842
  const pages: string[] = []
  let ops = ''
  let y = H - 50
  for (const l of lines) {
    const size = l.size ?? 10
    y -= (l.gap ?? 0) + size + 4
    if (y < 50) {
      pages.push(ops)
      ops = ''
      y = H - 50 - size
    }
    ops += `BT /${l.bold ? 'F2' : 'F1'} ${size} Tf 40 ${y} Td (${clean(l.text)}) Tj ET\n`
  }
  pages.push(ops)
  const objs: string[] = []
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  const kids: string[] = []
  pages.forEach((p, i) => {
    const pageNo = 5 + i * 2
    const contentNo = pageNo + 1
    kids.push(`${pageNo} 0 R`)
    objs[pageNo] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNo} 0 R >>`
    objs[contentNo] = `<< /Length ${p.length} >>\nstream\n${p}endstream`
  })
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = out.length
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`
  }
  const xref = out.length
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
    .join('')}`
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Blob([out], { type: 'application/pdf' })
}
