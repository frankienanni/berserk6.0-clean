import { apiJson } from "./api";

const SHARE_DB = "berserk-share-inbox";
const SHARE_STORE = "files";

export function imageToDataUrl(file, maxWidth = 1280, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (!file?.type?.startsWith("image/")) return reject(new Error(`${file?.name || "File"} is not an image.`));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Cannot read ${file.name}`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Invalid image: ${file.name}`));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadImage(file, { kind = "thirdparty", date = "unknown" } = {}) {
  const dataUrl = await imageToDataUrl(file);
  const result = await apiJson("/api/image-upload", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ dataUrl, name: file.name, kind, date }),
  }, { timeoutMs: 45000 });
  return { ...result, localPreview: dataUrl };
}

export async function uploadImages(files, options = {}, onProgress = () => {}) {
  const list = Array.from(files || []).filter((f) => f.type?.startsWith("image/")).slice(0, 12);
  const uploaded = [];
  for (let i = 0; i < list.length; i += 1) {
    uploaded.push(await uploadImage(list[i], options));
    onProgress(i + 1, list.length);
  }
  return uploaded;
}

export async function getSignedImageUrl(path) {
  if (!path) return "";
  const data = await apiJson(`/api/image-url?path=${encodeURIComponent(path)}`);
  return data.url || "";
}

export async function analyzeImages(files, mode = "extract_thirdparty") {
  const list = Array.from(files || []).slice(0, 8);
  const images = await Promise.all(list.map((f) => imageToDataUrl(f, 1200, 0.72)));
  return apiJson("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode, images }),
  }, { timeoutMs: 60000 });
}

function openShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SHARE_STORE)) req.result.createObjectStore(SHARE_STORE, { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function consumeSharedImages() {
  if (!("indexedDB" in window)) return [];
  const db = await openShareDb();
  const items = await new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE, "readwrite");
    const store = tx.objectStore(SHARE_STORE);
    const get = store.getAll();
    get.onsuccess = () => {
      const rows = get.result || [];
      store.clear();
      resolve(rows);
    };
    get.onerror = () => reject(get.error);
  });
  db.close();
  return items.map((x) => x.file).filter(Boolean);
}
