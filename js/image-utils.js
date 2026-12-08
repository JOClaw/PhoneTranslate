/**
 * Compresses and resizes an uploaded photo (e.g. iPhone camera image)
 * so it uploads rapidly on mobile networks while preserving crisp text legibility.
 */
export async function compressImageFile(file, maxDimension = 1600, quality = 0.92) {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const isStandardFormat = /^image\/(jpeg|png|webp)$/i.test(file.type || '');
  const isSmallEnough =
    img.width <= maxDimension &&
    img.height <= maxDimension &&
    file.size <= 800 * 1024;

  // Preserve original sharp pixels when image is already compact
  if (isStandardFormat && isSmallEnough) {
    const base64 = dataUrl.split(',')[1];
    return {
      base64,
      mimeType: file.type,
      dataUrl,
      width: img.width,
      height: img.height,
      sizeKB: Math.max(1, Math.round(file.size / 1024)),
    };
  }

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // White backdrop ensures transparent PNGs remain readable
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const outputMime = 'image/jpeg';
  const compressedDataUrl = canvas.toDataURL(outputMime, quality);
  const base64 = compressedDataUrl.split(',')[1];
  const approxBytes = Math.round((base64.length * 3) / 4);

  return {
    base64,
    mimeType: outputMime,
    dataUrl: compressedDataUrl,
    width,
    height,
    sizeKB: Math.max(1, Math.round(approxBytes / 1024)),
  };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('無法讀取圖片檔案，請重新選擇。'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('圖片格式無法解析，請改選 JPG 或 PNG 照片。'));
    img.src = src;
  });
}
