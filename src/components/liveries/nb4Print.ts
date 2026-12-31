import { apexSvg, type ApexFinish } from "./apex";
import { normalize, renderPanel, type Design } from "./art";
import { frames, sectionPath, sections } from "./noble";

const ppm = 400 / 25.4;

// Early Apex designs embedded small WebPs re-encoded by the upload canvas.
// Names alone can't identify an image. Compare decoded artwork before using
// the corresponding print master. Saved uploads stay untouched.
function pixels(image: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = image.naturalWidth;
  c.height = image.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

// Reuse the result across drag events without retaining discarded designs.
const resolved = new WeakMap<Design["assets"], Promise<Design["assets"]>>();
export function printAssets(d: Design) {
  const prior = resolved.get(d.assets);
  if (prior) return prior;
  const pending = resolvePrintAssets(d).catch((error) => {
    resolved.delete(d.assets);
    throw error;
  });
  resolved.set(d.assets, pending);
  return pending;
}
async function resolvePrintAssets(d: Design) {
  const assets = { ...d.assets };
  const checked = new Set<string>();
  for (const key of sections) {
    for (const { asset, text } of d.layers[key]) {
      if (
        !asset ||
        checked.has(asset) ||
        !/^(Gold|White|Carbon|Yellow)\.webp$/.test(text)
      )
        continue;
      checked.add(asset);
      const source = new Image();
      source.src = assets[asset];
      await source.decode();
      const [width, height] = text === "Gold.webp" ? [300, 97] : [378, 473];
      if (source.naturalWidth !== width || source.naturalHeight !== height)
        continue;
      const reference = new Image();
      reference.src = "/liveries/nb4/preview/" + text;
      await reference.decode();
      const a = pixels(source),
        b = pixels(reference);
      // Allow minor decoder rounding. Do not replace similarly named uploads.
      if (a.length !== b.length) continue;
      let delta = 0;
      for (let i = 0; i < a.length; i++) delta += Math.abs(a[i] - b[i]);
      if (delta / a.length > 1) continue;
      assets[asset] =
        text === "Gold.webp"
          ? "/liveries/nb4/Gold.webp"
          : "data:image/svg+xml;charset=utf-8," +
            encodeURIComponent(apexSvg(text.slice(0, -5) as ApexFinish));
    }
  }
  return assets;
}

export async function nb4Pages(input: Design, base: boolean, proof = false) {
  const d = normalize(input);
  if (!proof) d.assets = await printAssets(d);
  const pages = [];
  for (const key of sections) {
    const [width, height] = d.dimensions[key];
    const [label, x, y, w, h] = frames[key];
    if (width > 196 || height > 271)
      throw Error("This section exceeds the A4 print area.");
    let url: string;
    if (proof) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * ppm);
      canvas.height = Math.round(height * ppm);
      const ctx = canvas.getContext("2d")!;
      ctx.scale(canvas.width / w, canvas.height / h);
      ctx.translate(-x, -y);
      ctx.lineWidth = (0.2 * w) / width;
      ctx.stroke(sectionPath(key));
      url = canvas.toDataURL("image/png");
    } else {
      url = await renderPanel(d, key, ppm, base);
    }
    if (!url.startsWith("data:image/png"))
      throw Error("The browser could not render the full-size section.");
    pages.push({ label, width, height, url, portrait: true, proof });
  }
  return pages;
}

// Use a separate print document so app navigation and preview styles can't
// change the physical scale. No printer is selected or confirmed here.
export async function printNB4(pages: Awaited<ReturnType<typeof nb4Pages>>) {
  const frame = document.createElement("iframe");
  frame.title = "Noble NB4 print";
  frame.style.cssText =
    "position:fixed;left:-1200px;top:0;width:210mm;height:297mm;border:0";
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!,
      win = frame.contentWindow!;
    const style = doc.createElement("style");
    style.textContent = `
      @page {size: A4 portrait; margin: 0}
      body {margin:0; font:9pt sans-serif; print-color-adjust:exact; -webkit-print-color-adjust:exact}
      section {position:relative;width:210mm;height:296.8mm;break-inside:avoid}
      section + section {break-before:page}
      img {position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)}
      header,footer {position:absolute;left:10mm;right:10mm;display:flex;justify-content:space-between}
      header {top:7mm} footer {bottom:7mm}
      span {width:50mm;border-top:0.2mm solid;text-align:center}
    `;
    doc.head.append(style);
    for (const page of pages) {
      const block = doc.createElement("section");
      const header = doc.createElement("header");
      header.textContent =
        "Noble NB4 · " +
        page.label +
        (page.proof ? " · Paper test" : "") +
        " · Provisional size";
      const img = doc.createElement("img");
      img.style.width = page.width + "mm";
      img.style.height = page.height + "mm";
      img.src = page.url;
      const footer = doc.createElement("footer");
      footer.textContent = "A4 · Actual size · One-sided";
      const bar = doc.createElement("span");
      bar.textContent = "50 mm";
      footer.append(bar);
      block.append(header, img, footer);
      doc.body.append(block);
      await img.decode();
    }
    win.addEventListener(
      "afterprint",
      () => setTimeout(() => frame.remove(), 500),
      { once: true },
    );
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 300000);
  } catch {
    frame.remove();
    throw Error("Could not open printing. Download the A4 PDF instead.");
  }
}
