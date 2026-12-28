import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const OBSIDIAN_THEME = {
  bgStart: "#05060a",
  bgMid: "#080a12",
  bgEnd: "#06070d",
  border: "#22283a",
};

/** Deterministic Mulberry32 PRNG so regenerated SVGs remain stable across runs. */
export function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function fmt(num) {
  return Number(num).toFixed(2);
}

/** 4-point Hubble diffraction flare path centered at (cx, cy). */
export function flarePath(cx, cy, size) {
  const s = size;
  const i = s * 0.18;
  return `M ${fmt(cx)} ${fmt(cy - s)} Q ${fmt(cx + i)} ${fmt(cy - i)} ${fmt(cx + s)} ${fmt(cy)} Q ${fmt(cx + i)} ${fmt(cy + i)} ${fmt(cx)} ${fmt(cy + s)} Q ${fmt(cx - i)} ${fmt(cy + i)} ${fmt(cx - s)} ${fmt(cy)} Q ${fmt(cx - i)} ${fmt(cy - i)} ${fmt(cx)} ${fmt(cy - s)} Z`;
}

/** Write SVG under a content-hashed filename and prune prior versions with the same prefix. */
export function writeHashedSvg(assetsDir, prefix, svgContent) {
  const hash = crypto.createHash("sha256").update(svgContent, "utf8").digest("hex").slice(0, 8);
  const filename = `${prefix}-${hash}.svg`;
  const targetPath = path.join(assetsDir, filename);

  fs.mkdirSync(assetsDir, { recursive: true });
  const pattern = new RegExp(`^${prefix}(?:-[0-9a-f]{8}|-v\\d+)?\\.svg$`);
  for (const entry of fs.readdirSync(assetsDir)) {
    if (pattern.test(entry) && entry !== filename) {
      fs.unlinkSync(path.join(assetsDir, entry));
    }
  }
  fs.writeFileSync(targetPath, svgContent, "utf8");
  return `assets/${filename}`;
}
