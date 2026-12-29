/**
 * A QR code for `url` as SVG, with the LessonCloud mark in the middle. The mark covers about 5% of
 * the code; error correction Q restores up to 25%, so it still scans.
 */
export async function brandQr(url: string): Promise<string> {
  const QR = await import('qrcode');
  const svg = await QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'Q' });
  const size = Number(/viewBox="0 0 (\d+(?:\.\d+)?)/.exec(svg)?.[1]);
  if (!size) return svg;
  const box = size * 0.22;
  const at = (size - box) / 2;
  const inset = box * 0.08;
  const mark =
    `<rect x="${at}" y="${at}" width="${box}" height="${box}" rx="${box * 0.24}" fill="#fff"/>` +
    `<image href="/logo/lessoncloud-mark.svg" x="${at + inset}" y="${at + inset}" width="${box - inset * 2}" height="${box - inset * 2}"/>`;
  return svg.replace('</svg>', `${mark}</svg>`);
}
