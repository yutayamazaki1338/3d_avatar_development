import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";

const container = document.getElementById("app");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2f2f2);

const camera = new THREE.PerspectiveCamera(
  35,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);
camera.position.set(0, 1.4, 3.0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
container.appendChild(renderer.domElement);

const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
hemiLight.position.set(0, 2, 0);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
dirLight.position.set(1, 2, 1);
scene.add(dirLight);

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
const vrmUrl = "./avatar.vrm";
const clock = new THREE.Clock();
let currentVrm = null;
let isSpeaking = false;
let speakStartTime = 0;
let currentUtterance = null;
let lastViseme = 0;
let audioUnlocked = false;
let mouthKey = null;
let mediaStream = null;
let mediaRecorder = null;
let mediaChunks = [];
let isRecording = false;
let recordingState = "idle";
let debounceUntil = 0;
let recBlinkTimer = null;

const wsUrl = "ws://localhost:8765";
const sttUrl = "http://localhost:8765/stt";
const wsRetryMs = 3000;
let ws = null;
let wsRetryTimer = null;

const ui = createUi();
connectWebSocket();

function connectWebSocket() {
  if (ws) {
    try {
      ws.close();
    } catch {}
  }

  updateWsStatus("connecting");
  ws = new WebSocket(wsUrl);

  ws.addEventListener("open", () => {
    updateWsStatus("connected");
    console.log("WebSocket connected:", wsUrl);
    if (wsRetryTimer) {
      clearTimeout(wsRetryTimer);
      wsRetryTimer = null;
    }
  });

  ws.addEventListener("message", (event) => {
    try {
      const msg = JSON.parse(event.data);
      handleMessage(msg);
    } catch (err) {
      console.warn("Invalid WS message:", event.data);
    }
  });

  ws.addEventListener("close", () => {
    updateWsStatus("closed");
    console.log("WebSocket closed");
    scheduleReconnect();
  });

  ws.addEventListener("error", () => {
    updateWsStatus("error");
    scheduleReconnect();
  });
}

function scheduleReconnect() {
  if (wsRetryTimer) return;
  wsRetryTimer = setTimeout(() => {
    wsRetryTimer = null;
    connectWebSocket();
  }, wsRetryMs);
}

loader.load(
  vrmUrl,
  (gltf) => {
    const vrm = gltf.userData.vrm;
    if (!vrm) {
      console.error("VRM data not found in glTF.");
      return;
    }

    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((obj) => (obj.frustumCulled = false));
    scene.add(vrm.scene);
    vrm.scene.position.y = 0.20;

    currentVrm = vrm;
    applyPose(vrm);
    vrm.humanoid?.update?.();
  },
  undefined,
  (error) => {
    console.error("Failed to load VRM:", error);
  }
);

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener("resize", onResize);

function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  currentVrm?.update(delta);
  updateLipSync();
  renderer.render(scene, camera);
}

animate();

function applyPose(vrm) {
  const L = vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
  const R = vrm.humanoid.getNormalizedBoneNode("rightUpperArm");
  const LL = vrm.humanoid.getNormalizedBoneNode("leftLowerArm");
  const RL = vrm.humanoid.getNormalizedBoneNode("rightLowerArm");

  // Zero out pose first (prevents existing pose from overriding)
  L?.rotation.set(0, 0, 0);
  R?.rotation.set(0, 0, 0);
  LL?.rotation.set(0, 0, 0);
  RL?.rotation.set(0, 0, 0);

  // Lower arms: Z axis
  if (L) L.rotation.z = 0.9;
  if (R) R.rotation.z = -0.9;

  // Slight elbow bend
  if (LL) LL.rotation.z = 0.2;
  if (RL) RL.rotation.z = -0.2;

  // Ensure transforms are applied
  L?.updateMatrixWorld(true);
  R?.updateMatrixWorld(true);
}

function handleMessage(msg) {
  if (!msg || typeof msg.type !== "string") return;

  if (msg.type === "speak") {
    if (typeof msg.text !== "string" || msg.text.length === 0) return;
    setCaption("ai", msg.text);
    speakText(msg.text);
    if (recordingState === "processing") {
      setRecordingState("idle");
    }
  } else if (msg.type === "stop") {
    stopSpeak();
  } else if (msg.type === "stt") {
    if (typeof msg.text !== "string") return;
    setCaption("user", msg.text);
    if (recordingState === "uploading") {
      setRecordingState("processing");
    }
  } else if (msg.type === "error") {
    if (typeof msg.message !== "string") return;
    setSystemMessage(`Error: ${msg.message}`);
    handleRecordingError();
  } else if (msg.type === "audio") {
    console.warn("audio message not implemented yet");
  }
}

function speakText(text) {
  stopSpeak();

  if (!("speechSynthesis" in window)) {
    console.warn("speechSynthesis is not supported in this browser.");
    return;
  }

  if (!audioUnlocked) {
    console.warn("Audio is locked. Click 'Enable Audio' first.");
    updateAudioStatus("locked");
    return;
  }

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "ja-JP";

  utter.onstart = () => {
    isSpeaking = true;
    speakStartTime = performance.now();
  };

  utter.onend = () => {
    isSpeaking = false;
    resetMouth();
  };

  utter.onerror = () => {
    isSpeaking = false;
    resetMouth();
  };

  currentUtterance = utter;
  window.speechSynthesis.speak(utter);
}

function stopSpeak() {
  if (currentUtterance) {
    window.speechSynthesis.cancel();
    currentUtterance = null;
  }
  isSpeaking = false;
  resetMouth();
}

function updateLipSync() {
  if (!currentVrm) return;

  const t = performance.now();
  const amp = isSpeaking ? (Math.sin((t - speakStartTime) * 0.02) + 1) * 0.5 : 0;
  const value = Math.min(1.0, amp);

  // Avoid tiny oscillations when not speaking
  if (!isSpeaking && lastViseme !== 0) {
    setMouthValue(0);
    lastViseme = 0;
    return;
  }

  setMouthValue(value);
  lastViseme = value;
}

function setMouthValue(value) {
  if (!currentVrm) return;

  // VRM 1.0 expressionManager (A)
  const expr = currentVrm.expressionManager;
  if (expr && typeof expr.setValue === "function") {
    const key = resolveMouthKey(expr);
    if (key) {
      expr.setValue(key, value);
      if (typeof expr.update === "function") {
        expr.update();
      }
      return;
    }
    return;
  }

  // VRM 0.x blendShapeProxy (A)
  const proxy = currentVrm.blendShapeProxy;
  if (proxy && typeof proxy.setValue === "function") {
    proxy.setValue("A", value);
  }
}

function resetMouth() {
  setMouthValue(0);
}

function resolveMouthKey(expr) {
  if (mouthKey) return mouthKey;

  const candidates = ["aa", "A", "a", "oh", "O", "o"];
  const available = expr.expressions;

  if (available && typeof available.has === "function") {
    for (const key of candidates) {
      if (available.has(key)) {
        mouthKey = key;
        return mouthKey;
      }
    }
  }

  // Fallback: try the first candidate if we can't inspect
  mouthKey = candidates[0];
  return mouthKey;
}

function createUi() {
  const root = document.createElement("div");
  root.style.position = "fixed";
  root.style.left = "12px";
  root.style.bottom = "12px";
  root.style.zIndex = "10";
  root.style.fontFamily = "system-ui, sans-serif";
  root.style.fontSize = "12px";
  root.style.color = "#111";
  root.style.background = "rgba(255,255,255,0.85)";
  root.style.border = "1px solid #ddd";
  root.style.borderRadius = "8px";
  root.style.padding = "8px 10px";
  root.style.maxWidth = "70vw";
  root.style.pointerEvents = "auto";

  const status = document.createElement("div");
  status.textContent = "WS: connecting";
  status.style.marginBottom = "6px";

  const audio = document.createElement("div");
  audio.textContent = "Audio: locked";
  audio.style.marginBottom = "6px";

  const rec = document.createElement("div");
  rec.textContent = "Rec: idle";
  rec.style.marginBottom = "6px";

  const btn = document.createElement("button");
  btn.textContent = "Enable Audio";
  btn.style.marginBottom = "6px";
  btn.addEventListener("click", () => unlockAudio(btn, audio));

  const btnRecord = document.createElement("button");
  btnRecord.textContent = "Record";
  btnRecord.style.marginBottom = "6px";
  btnRecord.addEventListener("click", () => {
    const now = Date.now();
    if (now < debounceUntil) return;
    debounceUntil = now + 400;

    if (recordingState === "idle") {
      startRecording();
    } else if (recordingState === "recording") {
      stopRecording();
    }
  });

  const recIndicator = document.createElement("span");
  recIndicator.textContent = "● REC";
  recIndicator.style.marginLeft = "8px";
  recIndicator.style.color = "#c00";
  recIndicator.style.display = "none";

  const sys = document.createElement("div");
  sys.textContent = "System: ready";
  sys.style.marginBottom = "6px";

  const user = document.createElement("div");
  user.textContent = "User: ";
  user.style.marginBottom = "4px";

  const ai = document.createElement("div");
  ai.textContent = "AI: ";

  root.appendChild(status);
  root.appendChild(audio);
  root.appendChild(rec);
  root.appendChild(btn);
  root.appendChild(btnRecord);
  root.appendChild(recIndicator);
  root.appendChild(sys);
  root.appendChild(user);
  root.appendChild(ai);
  document.body.appendChild(root);

  return {
    root,
    status,
    audio,
    rec,
    btn,
    btnRecord,
    recIndicator,
    sys,
    user,
    ai,
  };
}

function unlockAudio(btn, audioEl) {
  if (!("speechSynthesis" in window)) {
    console.warn("speechSynthesis is not supported in this browser.");
    return;
  }

  const utter = new SpeechSynthesisUtterance(" ");
  utter.volume = 0.0;
  utter.onend = () => {
    audioUnlocked = true;
    updateAudioStatus("unlocked");
    btn.disabled = true;
  };
  utter.onerror = () => {
    updateAudioStatus("error");
  };
  window.speechSynthesis.speak(utter);
}

function updateWsStatus(state) {
  if (!ui?.status) return;
  ui.status.textContent = `WS: ${state}`;
}

function updateAudioStatus(state) {
  if (!ui?.audio) return;
  ui.audio.textContent = `Audio: ${state}`;
}

function setCaption(role, text) {
  if (!ui) return;
  if (role === "user" && ui.user) {
    ui.user.textContent = `User: ${text}`;
  } else if (role === "ai" && ui.ai) {
    ui.ai.textContent = `AI: ${text}`;
  }
}

function setRecordingState(state) {
  recordingState = state;
  if (ui?.rec) ui.rec.textContent = `Rec: ${state}`;

  if (!ui?.btnRecord) return;

  if (state === "idle") {
    ui.btnRecord.disabled = false;
    ui.btnRecord.textContent = "Record";
    ui.btnRecord.style.background = "";
    ui.btnRecord.style.color = "";
    setRecIndicator(false);
  } else if (state === "recording") {
    ui.btnRecord.disabled = false;
    ui.btnRecord.textContent = "Stop";
    ui.btnRecord.style.background = "#d32f2f";
    ui.btnRecord.style.color = "#fff";
    setRecIndicator(true);
  } else if (state === "uploading") {
    ui.btnRecord.disabled = true;
    ui.btnRecord.textContent = "Sending...";
    ui.btnRecord.style.background = "#999";
    ui.btnRecord.style.color = "#fff";
    setRecIndicator(false);
  } else if (state === "processing") {
    ui.btnRecord.disabled = true;
    ui.btnRecord.textContent = "Processing...";
    ui.btnRecord.style.background = "#999";
    ui.btnRecord.style.color = "#fff";
    setRecIndicator(false);
  } else if (state === "error") {
    ui.btnRecord.disabled = false;
    ui.btnRecord.textContent = "Record";
    ui.btnRecord.style.background = "";
    ui.btnRecord.style.color = "";
    setRecIndicator(false);
    // Recover to idle shortly after showing error
    setTimeout(() => {
      if (recordingState === "error") setRecordingState("idle");
    }, 800);
  }
}

function setSystemMessage(text) {
  if (!ui?.sys) return;
  ui.sys.textContent = `System: ${text}`;
}

async function startRecording() {
  if (isRecording) return;
  if (recordingState === "uploading" || recordingState === "processing") return;
  if (!navigator.mediaDevices?.getUserMedia) {
    setSystemMessage("getUserMedia not supported");
    setRecordingState("error");
    return;
  }

  try {
    if (!mediaStream) {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
  } catch (err) {
    console.warn("Microphone permission denied:", err);
    setSystemMessage("Mic permission denied");
    setRecordingState("error");
    return;
  }

  const mimeType = pickMimeType();
  try {
    mediaRecorder = mimeType
      ? new MediaRecorder(mediaStream, { mimeType })
      : new MediaRecorder(mediaStream);
  } catch (err) {
    console.warn("MediaRecorder init failed:", err);
    setSystemMessage("Recorder init failed");
    setRecordingState("error");
    return;
  }

  mediaChunks = [];
  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      mediaChunks.push(e.data);
    }
  };
  mediaRecorder.onstop = () => {
    const blob = new Blob(mediaChunks, { type: mediaRecorder.mimeType });
    uploadRecording(blob);
  };

  mediaRecorder.start();
  isRecording = true;
  setRecordingState("recording");
}

function stopRecording() {
  if (!mediaRecorder || mediaRecorder.state !== "recording") return;
  mediaRecorder.stop();
  isRecording = false;
  setRecordingState("uploading");
}

function pickMimeType() {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

async function uploadRecording(blob) {
  const form = new FormData();
  const ext = blob.type.includes("ogg") ? "ogg" : "webm";
  form.append("audio", blob, `recording.${ext}`);

  try {
    const res = await fetch(sttUrl, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      throw new Error(`STT upload failed: ${res.status}`);
    }
    if (recordingState === "uploading") {
      setRecordingState("processing");
    }
  } catch (err) {
    console.warn("Upload failed:", err);
    setSystemMessage("Upload failed");
    handleRecordingError();
  }
}

function handleRecordingError() {
  try {
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
    }
  } catch {}
  isRecording = false;
  setRecordingState("error");
}

function setRecIndicator(on) {
  if (!ui?.recIndicator) return;
  if (on) {
    ui.recIndicator.style.display = "inline";
    if (!recBlinkTimer) {
      let visible = true;
      recBlinkTimer = setInterval(() => {
        visible = !visible;
        ui.recIndicator.style.opacity = visible ? "1" : "0.2";
      }, 500);
    }
  } else {
    ui.recIndicator.style.display = "none";
    ui.recIndicator.style.opacity = "1";
    if (recBlinkTimer) {
      clearInterval(recBlinkTimer);
      recBlinkTimer = null;
    }
  }
}
