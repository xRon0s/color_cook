const STORAGE_KEY = "iroiro-data-v1";
const PALETTE_SIZE = 5;
const DEFAULT_SAMPLE_ID = "iroiro-default-sample";
const DEFAULT_INGREDIENTS = "default_img/IMG_8893.jpg";
const DEFAULT_DISH = "default_img/IMG_8895.jpg";
const state = { ingredients: [], dish: [], palette: [], photos: [], history: [], collection: [], title: "今日のひと皿" };
const previewUrls = { ingredients: [], dish: [] };
const $ = (selector) => document.querySelector(selector);
const canvas = $("#artwork");

function readStoredData() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    state.history = Array.isArray(data.history) ? data.history : [];
    state.collection = Array.isArray(data.collection) ? data.collection : [];
  } catch (error) {
    console.warn("保存データを読み込めませんでした。", error);
    state.history = [];
    state.collection = [];
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ history: state.history.slice(0, 20), collection: state.collection }));
  } catch (error) {
    showToast("保存できませんでした。ブラウザーの空き容量をご確認ください。");
    console.error("保存データを書き込めませんでした。", error);
  }
}

function attachUpload(id, key, previewId) {
  const input = document.getElementById(id);
  const zone = input.closest(".dropzone");
  input.addEventListener("change", () => setFiles(key, previewId, input.files));
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("drag-over");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("drag-over");
    setFiles(key, previewId, event.dataTransfer.files);
  });
}

function setFiles(key, previewId, fileList) {
  const files = Array.from(fileList || []).filter((file) => file.type.startsWith("image/"));
  if (!files.length) return;
  state[key] = files;
  const preview = document.getElementById(previewId);
  previewUrls[key].forEach((url) => URL.revokeObjectURL(url));
  previewUrls[key] = files.slice(0, 3).map((file) => URL.createObjectURL(file));
  preview.replaceChildren(...previewUrls[key].map((url) => {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "アップロードした画像のプレビュー";
    return image;
  }));
  if (files.length > 3) {
    const count = document.createElement("span");
    count.textContent = `+${files.length - 3}`;
    preview.append(count);
  }
  preview.closest(".dropzone").classList.add("has-files");
  $("#error-message").textContent = "";
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`${file.name} を読み込めませんでした。`));
    };
    image.src = url;
  });
}

function loadImageSource(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`${src} を読み込めませんでした。`));
    image.src = src;
  });
}

function colorDistance(a, b) {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

function edgeColors(pixels, width, height) {
  const counts = new Map();
  const step = Math.max(1, Math.floor(Math.min(width, height) / 40));
  const add = (x, y) => {
    const index = (y * width + x) * 4;
    const r = pixels[index], g = pixels[index + 1], b = pixels[index + 2];
    const key = `${Math.round(r / 32) * 32},${Math.round(g / 32) * 32},${Math.round(b / 32) * 32}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  };
  for (let x = 0; x < width; x += step) {
    for (let y = 0; y < Math.max(step, Math.floor(height * .08)); y += step) add(x, y);
    for (let y = Math.max(0, height - Math.floor(height * .08)); y < height; y += step) add(x, y);
  }
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < Math.max(step, Math.floor(width * .08)); x += step) add(x, y);
    for (let x = Math.max(0, width - Math.floor(width * .08)); x < width; x += step) add(x, y);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 16)
    .map(([key]) => key.split(",").map(Number));
}

function isOutsideFoodRegion(x, y, width, height) {
  const dx = (x / width - .5) / .285;
  const dy = (y / height - .468) / .185;
  return dx * dx + dy * dy > 1;
}

function rgbToHsv(r, g, b) {
  const values = [r, g, b].map((value) => value / 255);
  const max = Math.max(...values), min = Math.min(...values), delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === values[0]) hue = 60 * (((values[1] - values[2]) / delta) % 6);
    else if (max === values[1]) hue = 60 * ((values[2] - values[0]) / delta + 2);
    else hue = 60 * ((values[0] - values[1]) / delta + 4);
  }
  if (hue < 0) hue += 360;
  return [hue, max ? delta / max : 0, max];
}

function isBackgroundColor(r, g, b, backgrounds) {
  const lightness = (r + g + b) / 3;
  if ((Math.max(r, g, b) - Math.min(r, g, b)) < 22 && (lightness > 238 || lightness < 32)) return true;
  const [hue, saturation, value] = rgbToHsv(r, g, b);
  return backgrounds.some((color) => {
    if (colorDistance([r, g, b], color) < 48) return true;
    const [backgroundHue, backgroundSaturation, backgroundValue] = rgbToHsv(...color);
    const hueDifference = Math.min(Math.abs(hue - backgroundHue), 360 - Math.abs(hue - backgroundHue));
    return hueDifference < 14 && Math.abs(saturation - backgroundSaturation) < .24 && Math.abs(value - backgroundValue) < .34;
  });
}

function isWoodTone(r, g, b) {
  const [hue, saturation, value] = rgbToHsv(r, g, b);
  return hue >= 18 && hue <= 48 && saturation > .12 && value > .3 && value < .92;
}

function isGrayTone(r, g, b) {
  const [, saturation] = rgbToHsv(r, g, b);
  return saturation < .18;
}

async function extractColors(inputs) {
  const counts = new Map();
  for (const input of inputs) {
    const image = input instanceof Blob ? await loadImage(input) : await loadImageSource(input.src);
    const sample = document.createElement("canvas");
    const context = sample.getContext("2d", { willReadFrequently: true });
    const scale = Math.min(1, 150 / Math.max(image.naturalWidth, image.naturalHeight));
    sample.width = Math.max(1, Math.round(image.naturalWidth * scale));
    sample.height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
    const backgrounds = edgeColors(pixels, sample.width, sample.height);
    for (let y = 0; y < sample.height; y += 2) {
      for (let x = 0; x < sample.width; x += 2) {
        if (input.foodRegion === "dish" && isOutsideFoodRegion(x, y, sample.width, sample.height)) continue;
        const i = (y * sample.width + x) * 4;
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], alpha = pixels[i + 3];
        if (alpha < 200 || isBackgroundColor(r, g, b, backgrounds) || (input.excludeWood && isWoodTone(r, g, b)) || (input.excludeGray && isGrayTone(r, g, b))) continue;
        const key = `${Math.round(r / 24) * 24},${Math.round(g / 24) * 24},${Math.round(b / 24) * 24}`;
        const item = counts.get(key) || { r: 0, g: 0, b: 0, count: 0 };
        item.r += r;
        item.g += g;
        item.b += b;
        item.count++;
        counts.set(key, item);
      }
    }
  }
  const candidates = Array.from(counts.values())
    .map((item) => ({ color: [Math.round(item.r / item.count), Math.round(item.g / item.count), Math.round(item.b / item.count)], count: item.count }))
    .sort((a, b) => b.count - a.count);
  if (!candidates.length) throw new Error("色を抽出できませんでした。別の画像をお試しください。");
  const selected = [];
  for (const candidate of candidates) {
    if (selected.every((item) => colorDistance(item.color, candidate.color) > 42)) selected.push(candidate);
    if (selected.length === PALETTE_SIZE) break;
  }
  if (selected.length < PALETTE_SIZE) {
    for (const candidate of candidates) {
      if (selected.every((item) => colorDistance(item.color, candidate.color) > 12)) selected.push(candidate);
      if (selected.length === PALETTE_SIZE) break;
    }
  }
  const total = selected.reduce((sum, item) => sum + item.count, 0);
  return selected.map((item) => ({ color: item.color, ratio: item.count / total }));
}

function rgbToHex(rgb) {
  return `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

async function createPhotoSnapshots() {
  const snapshots = [];
  const selected = [...state.ingredients.slice(0, 2), ...state.dish.slice(0, 2)];
  for (const file of selected) {
    const image = await loadImage(file);
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    const photoCanvas = document.createElement("canvas");
    photoCanvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    photoCanvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = photoCanvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, photoCanvas.width, photoCanvas.height);
    context.drawImage(image, 0, 0, photoCanvas.width, photoCanvas.height);
    const kind = state.dish.includes(file) ? "料理" : "素材";
    snapshots.push({ kind, src: photoCanvas.toDataURL("image/jpeg", .68) });
  }
  return snapshots;
}

function renderPhotos(photos) {
  const strip = $("#photo-strip");
  strip.classList.toggle("has-photos", photos.length > 0);
  strip.innerHTML = photos.map((photo) => `<figure class="photo-preview"><img src="${photo.src}" alt="${escapeHtml(photo.kind)}の写真"><figcaption>${escapeHtml(photo.kind)}の写真</figcaption></figure>`).join("");
}

function renderPalette(palette) {
  $("#palette-swatches").innerHTML = palette.map((item) => `<span class="swatch" style="background:${rgbToHex(item.color)};flex:${Math.max(item.ratio * 100, 8)}"></span>`).join("");
  $("#palette-legend").innerHTML = palette.map((item) => `<div class="legend-item"><div class="legend-top"><span class="legend-dot" style="background:${rgbToHex(item.color)}"></span><span class="legend-percent">${Math.round(item.ratio * 100)}%</span></div><div class="legend-hex">${rgbToHex(item.color).toUpperCase()}</div></div>`).join("");
}

function drawArtwork(palette) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const context = canvas.getContext("2d");
  context.scale(dpr, dpr);
  const width = rect.width, height = rect.height;
  const weighted = [];
  for (const item of palette) {
    const repeats = Math.max(1, Math.round(item.ratio * 100 / 8));
    for (let i = 0; i < repeats; i++) weighted.push(rgbToHex(item.color));
  }
  const pick = () => weighted[Math.floor(Math.random() * weighted.length)] || "#bbc955";
  context.fillStyle = pick();
  context.fillRect(0, 0, width, height);
  for (let i = 0; i < 13; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const w = width * (.08 + Math.random() * .38);
    const h = height * (.08 + Math.random() * .72);
    context.beginPath();
    context.ellipse(x, y, w, h, (Math.random() - .5) * .8, 0, Math.PI * 2);
    context.fillStyle = pick();
    context.globalAlpha = .52 + Math.random() * .4;
    context.fill();
  }
  context.globalAlpha = 1;
  context.fillStyle = "rgba(255,255,255,.24)";
  context.beginPath();
  context.arc(width * .78, height * .28, Math.min(width, height) * .15, 0, Math.PI * 2);
  context.fill();
}

function todayLabel() {
  return new Intl.DateTimeFormat("ja-JP", { month: "2-digit", day: "2-digit" }).format(new Date()).replace("/", ".");
}

function makeEntry() {
  return { id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, title: state.title, date: new Date().toISOString(), palette: state.palette, photos: state.photos, artwork: canvas.toDataURL("image/png") };
}

async function ensureDefaultSample() {
  const existing = state.history.find((entry) => entry.id === DEFAULT_SAMPLE_ID);
  if (existing?.paletteVersion === 4) {
    state.history = [existing, ...state.history.filter((entry) => entry.id !== DEFAULT_SAMPLE_ID)];
    renderHistory();
    return;
  }
  const photos = [
    { kind: "素材", src: DEFAULT_INGREDIENTS },
    { kind: "料理", src: DEFAULT_DISH }
  ];
  try {
    const palette = await extractColors([
      { src: DEFAULT_INGREDIENTS, excludeWood: true, excludeGray: true },
      { src: DEFAULT_DISH, foodRegion: "dish", excludeGray: true }
    ]);
    const sample = {
      id: DEFAULT_SAMPLE_ID,
      title: "IMG_8895",
      date: existing?.date || "2026-12-01T00:00:00.000+09:00",
      palette,
      photos,
      artwork: "",
      paletteVersion: 4
    };
    state.history = [sample, ...state.history.filter((entry) => entry.id !== DEFAULT_SAMPLE_ID)].slice(0, 20);
    persist();
    renderHistory();
  } catch (error) {
    console.error("初期サンプルを作成できませんでした。", error);
    showToast("サンプル画像を読み込めませんでした。default_img の配置をご確認ください。");
  }
}

function renderHistory() {
  const list = $("#history-list");
  const entries = state.history.slice(0, 5);
  if (!entries.length) {
    list.innerHTML = '<div class="empty-state">まだ色の記録がありません。写真から、最初のパレットを作ってみましょう。</div>';
    return;
  }
  list.innerHTML = entries.map((entry, index) => `<button type="button" class="history-row" data-history-id="${escapeHtml(entry.id)}"><span class="history-number">${String(index + 1).padStart(2, "0")}</span><span class="history-name">${escapeHtml(entry.title)}<time class="history-date">${new Date(entry.date).toLocaleDateString("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit" })}</time></span><span class="mini-palette">${entry.palette.map((item) => `<span style="background:${rgbToHex(item.color)}"></span>`).join("")}</span><span class="history-open">↗</span></button>`).join("");
}

function showArtwork(dataUrl) {
  if (!dataUrl) {
    drawArtwork(state.palette);
    return;
  }
  const image = new Image();
  image.onload = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const context = canvas.getContext("2d");
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.drawImage(image, 0, 0, rect.width, rect.height);
  };
  image.src = dataUrl;
}

function restoreHistoryEntry(entry) {
  state.palette = entry.palette;
  state.photos = Array.isArray(entry.photos) ? entry.photos : [];
  state.title = entry.title;
  $("#dish-label").textContent = entry.title;
  $("#palette-date").textContent = new Intl.DateTimeFormat("ja-JP", { month: "2-digit", day: "2-digit" }).format(new Date(entry.date)).replace("/", ".");
  renderPalette(entry.palette);
  renderPhotos(state.photos);
  showArtwork(entry.artwork);
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function renderCollection() {
  $("#collection-count").textContent = state.collection.length;
  const grid = $("#collection-grid");
  if (!state.collection.length) {
    grid.innerHTML = '<div class="collection-empty">まだコレクションはありません。気に入ったパレットを保存してみましょう。</div>';
    return;
  }
  grid.innerHTML = state.collection.map((entry) => `<article class="collection-card"><canvas class="collection-art" data-id="${escapeHtml(entry.id)}"></canvas><div class="collection-palette">${entry.palette.map((item) => `<span style="background:${rgbToHex(item.color)}"></span>`).join("")}</div><div class="collection-card-info"><strong>${escapeHtml(entry.title)}</strong><time>${new Date(entry.date).toLocaleDateString("ja-JP", { month: "2-digit", day: "2-digit" })}</time></div><button class="remove-collection" data-remove="${escapeHtml(entry.id)}" aria-label="コレクションから削除">×</button></article>`).join("");
  grid.querySelectorAll(".collection-art").forEach((artCanvas) => {
    const entry = state.collection.find((item) => item.id === artCanvas.dataset.id);
    paintMiniArtwork(artCanvas, entry.palette);
  });
}

function paintMiniArtwork(target, palette) {
  const rect = target.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  target.width = Math.round(rect.width * dpr);
  target.height = Math.round(rect.height * dpr);
  const context = target.getContext("2d");
  context.scale(dpr, dpr);
  context.fillStyle = rgbToHex(palette[0].color);
  context.fillRect(0, 0, rect.width, rect.height);
  palette.slice(1).forEach((item, index) => {
    context.beginPath();
    context.ellipse(rect.width * (.2 + index * .19), rect.height * (.32 + (index % 2) * .3), rect.width * (.15 + item.ratio), rect.height * (.28 + item.ratio), index * .3, 0, Math.PI * 2);
    context.fillStyle = rgbToHex(item.color);
    context.globalAlpha = .8;
    context.fill();
  });
  context.globalAlpha = 1;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("show"), 2600);
}

async function analyze() {
  const files = [...state.ingredients, ...state.dish];
  if (!state.dish.length) {
    $("#error-message").textContent = "できあがりの写真を1枚以上アップロードしてください。";
    return;
  }
  const button = $("#analyze-button");
  button.disabled = true;
  button.querySelector("span").textContent = "色を抽出中…";
  $("#error-message").textContent = "";
  try {
    state.palette = await extractColors(files);
    state.photos = await createPhotoSnapshots();
    state.title = state.dish[0].name.replace(/\.[^.]+$/, "") || "今日のひと皿";
    $("#dish-label").textContent = state.title;
    $("#palette-date").textContent = todayLabel();
    renderPalette(state.palette);
    renderPhotos(state.photos);
    drawArtwork(state.palette);
    const entry = makeEntry();
    state.history = [entry, ...state.history.filter((item) => item.id !== entry.id)].slice(0, 20);
    persist();
    renderHistory();
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    $("#error-message").textContent = error.message || "画像の処理に失敗しました。";
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "色を抽出する";
  }
}

function saveCollection() {
  if (!state.palette.length) {
    showToast("先に写真から色を抽出してください。");
    return;
  }
  const entry = makeEntry();
  state.collection = [entry, ...state.collection.filter((item) => item.title !== entry.title)].slice(0, 30);
  persist();
  renderCollection();
  showToast("コレクションに保存しました。");
}

attachUpload("ingredients-input", "ingredients", "ingredients-preview");
attachUpload("dish-input", "dish", "dish-preview");
$("#analyze-button").addEventListener("click", analyze);
$("#save-button").addEventListener("click", saveCollection);
$("#regenerate-button").addEventListener("click", () => state.palette.length && drawArtwork(state.palette));
$("#download-button").addEventListener("click", () => {
  if (!state.palette.length) return showToast("先に作品を生成してください。");
  const link = document.createElement("a");
  link.download = `iroiro-${Date.now()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
});
$("#collection-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove]");
  if (!button) return;
  state.collection = state.collection.filter((entry) => entry.id !== button.dataset.remove);
  persist();
  renderCollection();
  showToast("コレクションから削除しました。");
});
$("#history-list").addEventListener("click", (event) => {
  const row = event.target.closest("[data-history-id]");
  if (!row) return;
  const entry = state.history.find((item) => item.id === row.dataset.historyId);
  if (entry) restoreHistoryEntry(entry);
});
window.addEventListener("resize", () => {
  if (state.palette.length) drawArtwork(state.palette);
});

readStoredData();
renderHistory();
renderCollection();
ensureDefaultSample();
