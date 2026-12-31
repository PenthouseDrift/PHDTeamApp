// Final dimensions are measured on the model. PDF coordinates are physical
// points, independent of canvas resolution, viewport size and screen density.
type Panel = {
  label: string;
  width: number;
  height: number;
  url: string;
  portrait?: boolean;
  proof?: boolean;
};
const overlap = 6;
const pt = (mm: number) => ((mm * 72) / 25.4).toFixed(5);

export function tileGrid({ width, height }: Pick<Panel, "width" | "height">) {
  if (![width, height].every((n) => Number.isFinite(n) && n > 0))
    throw new Error("Enter positive panel sizes in millimetres.");
  // Landscape A4 with room for the header, cut marks and calibration bar.
  const cols = Math.max(1, Math.ceil((width - overlap) / (270 - overlap)));
  const rows = Math.max(1, Math.ceil((height - overlap) / (164 - overlap)));
  if (cols * rows > 100)
    throw new Error(
      "Check the panel dimensions in millimetres before printing.",
    );
  return {
    cols,
    rows,
    tileW: (width - overlap) / cols + overlap,
    tileH: (height - overlap) / rows + overlap,
  };
}

// A small binary-safe PDF 1.4 document. Each PNG is embedded once, with its
// alpha channel as a soft mask. Adjacent sheets reuse the same image object.
class Pdf {
  private objects: Blob[] = [];
  private pages: number[] = [];
  private add(...parts: BlobPart[]) {
    return this.objects.push(new Blob(parts));
  }
  private stream(attributes: string, bytes: Blob) {
    return this.add(
      `<< ${attributes} /Length ${bytes.size} >>\nstream\n`,
      bytes,
      "\nendstream",
    );
  }
  async image(url: string) {
    if (!url.startsWith("data:image/png"))
      throw new Error("Please regenerate the PNG artwork before printing.");
    const source = new Image();
    source.src = url;
    await source.decode();
    const canvas = document.createElement("canvas");
    const w = (canvas.width = source.naturalWidth);
    const h = (canvas.height = source.naturalHeight);
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("The browser could not prepare the print image.");
    context.drawImage(source, 0, 0);
    const { data } = context.getImageData(0, 0, w, h);
    canvas.width = canvas.height = 0;
    const rgb = new Uint8Array(w * h * 3);
    const alpha = new Uint8Array(w * h);
    for (let i = 0; i < alpha.length; i++) {
      rgb[3 * i] = data[4 * i];
      rgb[3 * i + 1] = data[4 * i + 1];
      rgb[3 * i + 2] = data[4 * i + 2];
      alpha[i] = data[4 * i + 3];
    }
    const attrs = `/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /BitsPerComponent 8`;
    const embed = async (pixels: BlobPart, color: string) => {
      const raw = new Blob([pixels]);
      const compressed = typeof CompressionStream !== "undefined";
      const bytes = compressed
        ? await new Response(
            raw.stream().pipeThrough(new CompressionStream("deflate")),
          ).blob()
        : raw;
      return this.stream(
        `${attrs} /ColorSpace /${color}${compressed ? " /Filter /FlateDecode" : ""}`,
        bytes,
      );
    };
    const mask = await embed(alpha, "DeviceGray");
    return embed(rgb, `DeviceRGB /SMask ${mask} 0 R`);
  }
  page(image: number, commands: string, portrait = false) {
    this.portrait.push(portrait);
    this.pages.push(this.stream("", new Blob([commands])));
    this.images.push(image);
  }
  private portrait: boolean[] = [];
  private images: number[] = [];
  finish() {
    const font = this.add(
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    );
    const parent = this.objects.length + this.pages.length + 1;
    const children = this.pages.map((ref, i) =>
      this.add(
        `<< /Type /Page /Parent ${parent} 0 R /MediaBox [0 0 ${pt(this.portrait[i] ? 210 : 297)} ${pt(this.portrait[i] ? 297 : 210)}] /Resources << /Font << /F ${font} 0 R >> /XObject << /Art ${this.images[i]} 0 R >> >> /Contents ${ref} 0 R >>`,
      ),
    );
    this.add(
      `<< /Type /Pages /Count ${children.length} /Kids [${children.map((n) => n + " 0 R").join(" ")}] >>`,
    );
    const root = this.add(
      `<< /Type /Catalog /Pages ${parent} 0 R /ViewerPreferences << /PrintScaling /None >> >>`,
    );
    const parts = [new Blob(["%PDF-1.4\n%âãÏÓ\n"])];
    let offset = parts[0].size;
    const offsets = ["0000000000 65535 f "];
    this.objects.forEach((obj, i) => {
      offsets.push(String(offset).padStart(10, "0") + " 00000 n ");
      const part = new Blob([`${i + 1} 0 obj\n`, obj, "\nendobj\n"]);
      parts.push(part);
      offset += part.size;
    });
    return new Blob(
      [
        ...parts,
        `xref\n0 ${offsets.length}\n${offsets.join("\n")}\ntrailer\n<< /Size ${offsets.length} /Root ${root} 0 R >>\nstartxref\n${offset}\n%%EOF\n`,
      ],
      { type: "application/pdf" },
    );
  }
}

function sheet(
  name: string,
  p: Panel,
  row: number,
  col: number,
  grid: ReturnType<typeof tileGrid>,
) {
  if (p.portrait) {
    const title = p.label.replace(/[^a-z0-9 .-]/gi, " ");
    return [
      "0.09 0.1 0.14 rg 0.09 0.1 0.14 RG 0.5 w",
      `BT /F 9 Tf ${pt(10)} ${pt(287)} Td (Noble NB4 - ${title} - ${p.proof ? "Paper test - " : ""}Provisional size) Tj ET`,
      "q",
      `${pt(p.width)} 0 0 ${pt(p.height)} ${pt((210 - p.width) / 2)} ${pt((297 - p.height) / 2)} cm /Art Do`,
      "Q",
      `BT /F 9 Tf ${pt(10)} ${pt(8)} Td (A4 - Actual size - One-sided) Tj ET`,
      `BT /F 8 Tf ${pt(125)} ${pt(8)} Td (CHECK 50 mm) Tj ET`,
      `${pt(150)} ${pt(9)} m ${pt(200)} ${pt(9)} l S`,
    ].join(" ");
  }
  const { tileW: w, tileH: h, cols, rows } = grid;
  const x = (297 - w) / 2,
    y = (210 - h) / 2;
  const left = x - col * (w - overlap),
    bottom = y - (rows - row - 1) * (h - overlap);
  const line = (a: number, b: number, c: number, d: number) =>
    `${pt(a)} ${pt(b)} m ${pt(c)} ${pt(d)} l S`;
  const label = (a: number, b: number, size: number, text: string) =>
    `BT /F ${size} Tf ${pt(a)} ${pt(b)} Td (${text.replace(/[^ -~]/g, " ").replace(/[\\()]/g, "\\$&")}) Tj ET`;
  const marks = [];
  for (const u of [-1, 1]) {
    for (const v of [-1, 1]) {
      const a = u === 1 ? x + w : x,
        b = v === 1 ? y + h : y;
      marks.push(line(a + u, b, a + 3 * u, b), line(a, b + v, a, b + 3 * v));
    }
  }
  const tiled = rows * cols > 1;
  return [
    "0.09 0.1 0.14 rg 0.09 0.1 0.14 RG 0.5 w",
    label(13.5, 196, 11, name.slice(0, 23) + "   /   " + p.label.slice(0, 20)),
    label(197, 196, 10, `${+p.width.toFixed(2)} x ${+p.height.toFixed(2)} mm`),
    label(245, 196, 9, `Row ${row + 1}/${rows}    Column ${col + 1}/${cols}`),
    "q",
    `${pt(x)} ${pt(y)} ${pt(w)} ${pt(h)} re W n`,
    `${pt(p.width)} 0 0 ${pt(p.height)} ${pt(left)} ${pt(bottom)} cm /Art Do`,
    "Q",
    ...marks,
    label(13.5, 12, 9, "A4 LANDSCAPE   /   PRINT AT 100% (ACTUAL SIZE)"),
    label(
      128,
      12,
      9,
      tiled
        ? "Trim at marks. Overlap sheets by 6 mm."
        : "Trim at the corner marks.",
    ),
    label(201, 12, 8, "CHECK 50 mm"),
    line(232, 13, 282, 13),
    line(232, 11, 232, 15),
    line(282, 11, 282, 15),
  ].join("\n");
}

export async function kitPdf(name: string, panels: Panel[]) {
  if (!panels.length) throw new Error("Choose at least one panel to print.");
  const pdf = new Pdf();
  for (const panel of panels) {
    const grid = panel.portrait
      ? { cols: 1, rows: 1, tileW: panel.width, tileH: panel.height }
      : tileGrid(panel);
    const image = await pdf.image(panel.url);
    for (let row = 0; row < grid.rows; row++)
      for (let col = 0; col < grid.cols; col++) {
        pdf.page(image, sheet(name, panel, row, col, grid), panel.portrait);
      }
  }
  return pdf.finish();
}

export async function printKit(name: string, panels: Panel[]): Promise<void> {
  const pdf = await kitPdf(name, panels);
  const a = document.createElement("a");
  const url = URL.createObjectURL(pdf);
  a.href = url;
  a.download =
    (name.trim().replace(/[^a-zA-Z0-9_-]+/g, "-") || "Livery") + "-A4.pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
