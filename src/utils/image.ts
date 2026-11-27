export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960
): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvas.toDataURL('image/jpeg', 0.84);
}

/**
 * Prepares a receipt photo or screenshot for Tesseract OCR:
 * - Resolves browser EXIF orientation automatically by drawing to canvas
 * - Upscales smaller receipts (e.g. 600px screenshots -> ~1800px) and downscales giant 4K photos (max 2000px)
 * - Normalizes paper white and colored ink (blue/thermal/shaded headers) without erasing thin text strokes
 */
export async function prepareImageForOcr(file: File): Promise<string> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const longestSide = Math.max(img.width, img.height);
  let scale = 1;
  if (longestSide > 2000) {
    scale = 2000 / longestSide;
  } else if (longestSide > 0 && longestSide < 1500) {
    scale = Math.min(3.2, 1800 / longestSide);
  }

  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Convert to clean high-contrast grayscale using luminance weighted for both black and blue/colored ink
  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const px = imgData.data;
  const hist = new Uint32Array(256);
  const totalPixels = targetW * targetH;

  for (let i = 0; i < px.length; i += 4) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const minChan = Math.min(r, g, b);
    // Blending luminance with min-channel pops colored (e.g. blue) ink cleanly off tinted paper
    const lum = Math.round(0.65 * luma + 0.35 * minChan);
    hist[lum] += 1;
  }

  let low = 0;
  let high = 255;
  let cum = 0;
  const lowCut = totalPixels * 0.01;
  const highCut = totalPixels * 0.94;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum <= lowCut) low = v;
    if (cum <= highCut) high = v;
  }

  high = Math.max(high, 160);
  const span = Math.max(48, high - low);
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const lum = 0.65 * luma + 0.35 * Math.min(r, g, b);
    const norm = Math.max(0, Math.min(255, ((lum - low) * 255) / span));
    // Lift shaded light-blue/cream paper background cleanly to white while preserving anti-aliased edges
    const out = norm >= 210 ? 255 : Math.round(norm);
    px[i] = out;
    px[i + 1] = out;
    px[i + 2] = out;
    px[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const png = canvas.toDataURL('image/png');
  if (png.length > 5_000_000) {
    return canvas.toDataURL('image/jpeg', 0.92);
  }
  return png;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image file'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported or corrupted image format'));
    image.src = dataUrl;
  });
}
