import { pipeline, env } from "@huggingface/transformers";
import "./style.css";

env.allowLocalModels = false;
env.useBrowserCache = true;

const $ = (id) => document.getElementById(id);
const fileInput = $("fileInput");
const dropZone = $("dropZone");
const results = $("results");
const toolbar = $("toolbar");
const progressWrap = $("progressWrap");
const statusBox = $("status");
const processBtn = $("processBtn");
let selectedFiles = [];
let segmenter = null;
let busy = false;

function setStatus(message, error = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle("hidden", !message);
  statusBox.classList.toggle("error", error);
}
function setProgress(done, total, label) {
  progressWrap.classList.remove("hidden");
  $("progressLabel").textContent = label;
  $("progressPercent").textContent = `${Math.round((done / Math.max(total, 1)) * 100)}%`;
  $("progressBar").style.width = `${(done / Math.max(total, 1)) * 100}%`;
}
function safeName(name) {
  return name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_") || "image";
}
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read image")); };
    img.src = url;
  });
}
async function getSegmenter() {
  if (segmenter) return segmenter;
  setStatus("Downloading the AI model for the first time. This may take a while…");
  try {
    segmenter = await pipeline("image-segmentation", "Xenova/modnet", {
      device: "webgpu"
    });
  } catch (webgpuError) {
    // Fallback to WASM if WebGPU is unavailable or model initialization fails.
    segmenter = await pipeline("image-segmentation", "Xenova/modnet", {
      device: "wasm"
    });
  }
  return segmenter;
}
function maskToCanvas(mask) {
  const width = mask.width;
  const height = mask.height;
  const data = mask.data;
  const channels = mask.channels || Math.max(1, Math.floor(data.length / (width * height)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const imageData = ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    let v = data[i * channels];
    if (v <= 1) v *= 255;
    const p = i * 4;
    imageData.data[p] = 255;
    imageData.data[p + 1] = 255;
    imageData.data[p + 2] = 255;
    imageData.data[p + 3] = Math.max(0, Math.min(255, v));
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}
function canvasBlob(canvas, type, quality = 0.94) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not export image")), type, quality));
}
async function removeBackground(file, ai) {
  const { img, url } = await loadImage(file);
  try {
    const prediction = await ai(img);
    if (!prediction?.length || !prediction[0]?.mask) {
      throw new Error("The AI model did not return a foreground mask.");
    }
    const maskCanvas = maskToCanvas(prediction[0].mask);
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    const scaledMask = document.createElement("canvas");
    scaledMask.width = width;
    scaledMask.height = height;
    const mctx = scaledMask.getContext("2d");
    mctx.drawImage(maskCanvas, 0, 0, width, height);

    const cutout = document.createElement("canvas");
    cutout.width = width;
    cutout.height = height;
    const ctx = cutout.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const maskData = mctx.getImageData(0, 0, width, height).data;
    for (let i = 0; i < width * height; i++) {
      imageData.data[i * 4 + 3] = maskData[i * 4 + 3];
    }
    ctx.putImageData(imageData, 0, 0);

    const pngBlob = await canvasBlob(cutout, "image/png");
    const jpgCanvas = document.createElement("canvas");
    jpgCanvas.width = width;
    jpgCanvas.height = height;
    const jctx = jpgCanvas.getContext("2d");
    jctx.fillStyle = $("bgColor").value;
    jctx.fillRect(0, 0, width, height);
    jctx.drawImage(cutout, 0, 0);
    const jpgBlob = await canvasBlob(jpgCanvas, "image/jpeg", 0.93);
    return { pngBlob, jpgBlob };
  } finally {
    URL.revokeObjectURL(url);
  }
}
function addCard(file, index) {
  const card = document.createElement("article");
  card.className = "result-card";
  card.innerHTML = `
    <div class="preview"><span class="card-state">Waiting to process</span></div>
    <div class="card-info">
      <div class="filename" title=""></div>
      <div class="card-state">Queued</div>
      <div class="downloads"></div>
    </div>`;
  card.querySelector(".filename").textContent = file.name;
  card.querySelector(".filename").title = file.name;
  card.dataset.index = index;
  results.appendChild(card);
  return card;
}
function makeDownload(blob, filename, label) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.textContent = label;
  link.addEventListener("click", () => setTimeout(() => URL.revokeObjectURL(url), 30000), { once: true });
  return link;
}
function showResult(card, file, output) {
  const preview = card.querySelector(".preview");
  preview.innerHTML = "";
  const img = document.createElement("img");
  const pngUrl = URL.createObjectURL(output.pngBlob);
  img.src = pngUrl;
  img.alt = "Background removed preview";
  preview.appendChild(img);
  card.querySelector(".card-state").textContent = "Background removed";
  const stem = safeName(file.name);
  const downloads = card.querySelector(".downloads");
  downloads.append(
    makeDownload(output.pngBlob, `${stem}-no-background.png`, "Download PNG"),
    makeDownload(output.jpgBlob, `${stem}-background.jpg`, "Download JPG")
  );
  card._previewUrl = pngUrl;
}
function chooseFiles(files) {
  const accepted = Array.from(files).filter(f => /^image\/(png|jpeg|webp)$/.test(f.type));
  if (!accepted.length) {
    setStatus("Please choose JPG, PNG or WebP image files.", true);
    return;
  }
  if (accepted.length > 40) {
    setStatus("Please select up to 40 images per batch.", true);
    return;
  }
  selectedFiles = accepted;
  results.querySelectorAll(".result-card").forEach(card => {
    if (card._previewUrl) URL.revokeObjectURL(card._previewUrl);
  });
  results.innerHTML = "";
  selectedFiles.forEach(addCard);
  $("fileCount").textContent = `${selectedFiles.length} image${selectedFiles.length === 1 ? "" : "s"}`;
  toolbar.classList.remove("hidden");
  dropZone.classList.add("hidden");
  progressWrap.classList.add("hidden");
  setStatus("Ready. Processing happens in your browser; large images may take longer.");
}
$("chooseBtn").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", e => chooseFiles(e.target.files));
$("clearBtn").addEventListener("click", () => {
  selectedFiles = [];
  results.querySelectorAll(".result-card").forEach(card => { if (card._previewUrl) URL.revokeObjectURL(card._previewUrl); });
  results.innerHTML = "";
  toolbar.classList.add("hidden");
  dropZone.classList.remove("hidden");
  progressWrap.classList.add("hidden");
  setStatus("");
  fileInput.value = "";
});
["dragenter", "dragover"].forEach(type => dropZone.addEventListener(type, e => {
  e.preventDefault(); dropZone.classList.add("dragover");
}));
["dragleave", "drop"].forEach(type => dropZone.addEventListener(type, e => {
  e.preventDefault(); dropZone.classList.remove("dragover");
}));
dropZone.addEventListener("drop", e => chooseFiles(e.dataTransfer.files));

processBtn.addEventListener("click", async () => {
  if (busy || !selectedFiles.length) return;
  busy = true;
  processBtn.disabled = true;
  $("clearBtn").disabled = true;
  try {
    const ai = await getSegmenter();
    let completed = 0;
    for (let i = 0; i < selectedFiles.length; i++) {
      const card = results.querySelector(`[data-index="${i}"]`);
      card.querySelector(".card-state").textContent = "Processing…";
      setProgress(completed, selectedFiles.length, `Removing background ${i + 1} of ${selectedFiles.length}`);
      try {
        const output = await removeBackground(selectedFiles[i], ai);
        showResult(card, selectedFiles[i], output);
      } catch (err) {
        card.querySelector(".card-state").textContent = `Could not process: ${err.message}`;
      }
      completed++;
      setProgress(completed, selectedFiles.length, `Processed ${completed} of ${selectedFiles.length}`);
    }
    setStatus("Finished. Download each image as a transparent PNG or a JPG with your selected background colour.");
  } catch (err) {
    setStatus(`AI model could not start: ${err.message}. Try a modern browser and check your internet connection for the first model download.`, true);
  } finally {
    busy = false;
    processBtn.disabled = false;
    $("clearBtn").disabled = false;
  }
});
