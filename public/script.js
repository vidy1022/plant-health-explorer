const MODEL_URL = "/model/"; // model folder inside public/model/

let model;

const video = document.getElementById("webcam");
const canvas = document.getElementById("canvas");
const captureBtn = document.getElementById("captureBtn");
const uploadImage = document.getElementById("uploadImage");
const uploadPreview = document.getElementById("uploadPreview");

let startCameraBtn = document.getElementById('startCameraBtn');
let switchCameraBtn = document.getElementById('switchCameraBtn');
let currentStream = null;
let currentFacing = 'environment'; // 'environment' (rear) or 'user' (front)
let takePhotoBtn = document.getElementById('takePhotoBtn');

async function init() {
  try {
    model = await tmImage.load(
      MODEL_URL + "model.json",
      MODEL_URL + "metadata.json"
    );
    console.log("Model loaded successfully");
  } catch (error) {
    console.error("Error loading model:", error);
    alert("Error loading model. Check console.");
  }
}

init();

async function startCamera(preferFacing = 'environment'){
  // stop previous stream
  stopStream();
  const constraints = { video: { facingMode: { ideal: preferFacing } }, audio: false };
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    currentStream = stream;
    video.srcObject = stream;
    // attempt to play (some browsers require play() on gesture)
    try { await video.play(); } catch(e){}

    // reveal switch camera if multiple video inputs exist
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter(d => d.kind === 'videoinput');
      if (videoInputs.length > 1) {
        if (switchCameraBtn) switchCameraBtn.hidden = false;
      } else {
        if (switchCameraBtn) switchCameraBtn.hidden = true;
      }
    } catch (e) { if (switchCameraBtn) switchCameraBtn.hidden = true; }

    if (startCameraBtn) startCameraBtn.hidden = true;
    return stream;
  } catch (err) {
    console.warn('startCamera failed with facingMode', preferFacing, err);
    // fallback to any camera
    try {
      const fallback = await navigator.mediaDevices.getUserMedia({ video: true });
      currentStream = fallback;
      video.srcObject = fallback;
      try { await video.play(); } catch(e){}
      if (startCameraBtn) startCameraBtn.hidden = true;
      return fallback;
    } catch (err2) {
      console.error('Fallback camera failed', err2);
      throw err2;
    }
  }
}

function stopStream(){
  if (!currentStream) return;
  try {
    currentStream.getTracks().forEach(t => t.stop());
  } catch(e){}
  currentStream = null;
  try { video.srcObject = null; } catch(e){}
  if (startCameraBtn) startCameraBtn.hidden = false;
}

if (startCameraBtn) startCameraBtn.addEventListener('click', async () => {
  try {
    await startCamera(currentFacing);
  } catch (e) {
    alert('Unable to access camera. Check permissions.');
  }
});

if (switchCameraBtn) switchCameraBtn.addEventListener('click', async () => {
  currentFacing = currentFacing === 'environment' ? 'user' : 'environment';
  try {
    await startCamera(currentFacing);
  } catch (e) {
    console.warn('Switch camera failed', e);
  }
});

// Take Photo button: triggers the file input with capture (mobile camera)
if (takePhotoBtn && uploadImage) {
  takePhotoBtn.addEventListener('click', (e) => {
    // ensure input has capture attribute set to rear camera
    try { uploadImage.setAttribute('capture', 'environment'); } catch (e) {}
    uploadImage.click();
  });
}

async function classifyImage(image) {
  if (!model) {
    alert("Model not loaded yet!");
    return;
  }
  try {
    showLoading(true);

    const predictions = await model.predict(image);
    predictions.sort((a,b)=>b.probability-a.probability);
    const top = predictions[0];

    document.getElementById("prediction").innerText = top.className;
    document.getElementById("confidence").innerText =
      "Confidence: " + (top.probability*100).toFixed(1) + "%";

    // render result bars
    renderResults(predictions);

    const response = await fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(top)
    });

    const data = await response.json();
    // Render AI explanation as Markdown (marked loaded from CDN)
    if (window.marked) {
      document.getElementById("aiResponse").innerHTML = marked.parse(data.explanation || "");
    } else {
      document.getElementById("aiResponse").innerText = data.explanation;
    }
  } catch (err) {
    console.error(err);
    alert('Error during prediction. See console.');
  } finally {
    showLoading(false);
  }
}

function showLoading(enabled){
  const overlay = document.getElementById('loading');
  if (!overlay) return;
  // toggle a class so CSS controls display (prevents ID rule overriding [hidden])
  overlay.classList.toggle('visible', !!enabled);
  overlay.hidden = !enabled;
  captureBtn.disabled = enabled;
  uploadImage.disabled = enabled;
}

function renderResults(predictions){
  const container = document.getElementById('results');
  if (!container) return;
  container.innerHTML = '';

  // show top 5 predictions (or fewer)
  const slice = predictions.slice(0,6);
  slice.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'result-row';

    const label = document.createElement('div');
    label.className = 'result-label';
    label.textContent = p.className;

    const barWrap = document.createElement('div');
    barWrap.className = 'bar-wrap';

    const bar = document.createElement('div');
    bar.className = 'bar-fill c' + (i % 6);
    // start at 4% to make animation visible
    bar.style.width = '4%';

    // set width on next tick so transition animates
    requestAnimationFrame(() => {
      bar.style.width = (p.probability*100).toFixed(1) + '%';
    });

    barWrap.appendChild(bar);

    const percent = document.createElement('div');
    percent.className = 'percentage';
    percent.textContent = Math.round(p.probability*100) + '%';

    row.appendChild(label);
    row.appendChild(barWrap);
    row.appendChild(percent);

    container.appendChild(row);
  });
}

//
// 🔥 THIS PART WAS MISSING
//

captureBtn.addEventListener("click", async () => {
  // hide upload preview when capturing from webcam
  if (uploadPreview) uploadPreview.hidden = true;

  // ensure camera is started (on mobile this must be triggered by user gesture)
  if (!video.srcObject) {
    try {
      await startCamera(currentFacing);
    } catch (e) {
      console.error('Cannot start camera for capture', e);
      alert('Cannot access camera. Use upload or check permissions.');
      return;
    }
  }

  // make sure video has dimensions before drawing
  const ctx = canvas.getContext("2d");
  canvas.width = video.videoWidth || 1280;
  canvas.height = video.videoHeight || 720;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  classifyImage(canvas);
});

uploadImage.addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;

  // show preview
  const objectUrl = URL.createObjectURL(file);
  if (uploadPreview) {
    uploadPreview.src = objectUrl;
    uploadPreview.hidden = false;
  }

  const img = new Image();
  img.onload = () => {
    classifyImage(img);
    // release blob URL after image loads
    try { URL.revokeObjectURL(objectUrl); } catch (e) {}
  };
  img.src = objectUrl;
});