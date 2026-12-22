const MAX_EDGE = 2000;
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Shrinks a phone photo so it uploads on a weak network. Re-encoding also
 * drops camera metadata such as GPS position.
 */
export async function compressPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
    throw new Error('This photo is too large. Take it again from closer');
  } finally {
    bitmap.close();
  }
}
