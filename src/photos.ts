import type { Board } from "./model";
import { localImage } from "./sources.mjs";

// An imported photo has a numeric source just like the prepared clips.
// Its pixels and object URL never enter a board, a prompt or a history step.
const urls = new Map<number, string>();
export function poster(image: number) {
  return localImage(image) ? urls.get(image) : "/clip-" + image + ".webp";
}
export const photoTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
];
const store = "photos";
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("studio.photos.1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(store);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

export async function loadPhotos(pages: Record<string, { board: Board }>) {
  const images = new Set(
    Object.values(pages)
      .flatMap(({ board }) => [
        ...board.shots.map((s) => s.image),
        ...(board.graphics ?? []).flatMap(
          (g) => g.media?.map((p) => p.image) ?? [],
        ),
      ])
      .filter(localImage),
  );
  if (!images.size) return true;
  const db = await database();
  try {
    const tx = db.transaction(store);
    for (const image of images) {
      const get = tx.objectStore(store).get(image);
      get.onsuccess = () => {
        const saved = get.result;
        if (urls.has(image) || !saved) return;
        const photo =
          saved instanceof Blob
            ? saved
            : saved.bytes instanceof ArrayBuffer
              ? new Blob([saved.bytes], { type: saved.type })
              : null;
        if (photo) urls.set(image, URL.createObjectURL(photo));
      };
    }
    await settled(tx);
    return [...images].every((i) => urls.has(i));
  } finally {
    db.close();
  }
}

function settled(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

async function readPhoto(file: File) {
  if (!photoTypes.includes(file.type))
    throw Error("Choose a JPEG, PNG, WebP or AVIF image.");
  if (file.size > 24 * 1024 * 1024) throw Error("Choose an image under 24 MB.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("Couldn’t read this image. Try another file.");
  });
  try {
    // Keep one usable local master, upright and without camera metadata.
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Couldn’t open this image.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Couldn’t save this image."))),
        "image/webp",
        0.93,
      ),
    );
    return blob;
  } finally {
    bitmap.close();
  }
}

export async function importPhotos(files: File[]) {
  const prepared: { name: string; image: number; photo: Blob }[] = [];
  for (const file of files) {
    const photo = await readPhoto(file);
    const name =
      file.name
        .replace(/\.[^.]+$/, "")
        .trim()
        .slice(0, 42) || "Photo";
    let image: number;
    do {
      image = crypto.getRandomValues(new Uint32Array(1))[0];
    } while (
      !localImage(image) ||
      urls.has(image) ||
      prepared.some((p) => p.image === image)
    );
    prepared.push({ name, image, photo });
  }
  try {
    const db = await database();
    try {
      // Private WebKit sessions can store buffers even when Blob writes fail.
      // Finish reading every file before opening the atomic transaction.
      const records = await Promise.all(
        prepared.map(async ({ image, photo }) => ({
          image,
          bytes: await photo.arrayBuffer(),
          type: photo.type,
        })),
      );
      const tx = db.transaction(store, "readwrite");
      for (const { image, bytes, type } of records)
        tx.objectStore(store).add({ bytes, type }, image);
      await settled(tx);
    } finally {
      db.close();
    }
  } catch {
    throw Error(
      "Couldn’t store the image. Check the available space in this browser.",
    );
  }
  return prepared.map(({ name, image, photo }) => {
    urls.set(image, URL.createObjectURL(photo));
    return { name, image };
  });
}
