import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  deleteField
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDAbxgbFQAnMntaPXzgsB5glxhmw3k4S8g",
  authDomain: "sattutor-1600.firebaseapp.com",
  projectId: "sattutor-1600",
  storageBucket: "sattutor-1600.firebasestorage.app",
  messagingSenderId: "442722499159",
  appId: "1:442722499159:web:a347920a6c9a39f6874112"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

let currentUser = null;
let authReady = false;

// Оптимизация лимитов Firestore (до 1000+ активных пользователей в день на бесплатном тарифе):
// — Сохранение Профиля и Study Plan синхронизируется быстро (~1.2 сек) для мгновенного переноса между устройствами
// — Ответы и словарь объединяются в 1 запись с задержкой 15 секунд
// — Частые тики таймера (sat_study_meta_v1) синхронизируются раз в 3 минуты или при уходе со страницы
// — Одинаковые данные повторно в облако не отправляются
const FAST_SYNC_DELAY_MS = 1200;         // 1.2 сек для Profile и Study Plan
const IMPORTANT_SYNC_DELAY_MS = 15000;   // 15 сек для прогресса тестов / словаря
const LAZY_SYNC_DELAY_MS = 180000;       // 3 мин для счётчика времени
const FAST_SYNC_KEYS = new Set(["sat_profile_v1", "sat_custom_study_plan_v1"]);
const LOW_PRIORITY_KEYS = new Set(["sat_study_meta_v1"]);
const UNSYNCED_KEY = "sat_unsynced_v1";
const LOCAL_ONLY_KEYS = new Set(["sat_auth_user_v1", "sat_active_tab_v1", UNSYNCED_KEY]);
const AUTH_UI_CACHE_KEY = "sat_auth_user_v1";

let fastSyncTimer = null;
let importantSyncTimer = null;
let lazySyncTimer = null;
let retrySaveTimer = null;
let retrySaveDelayMs = 60000;
let saveInFlight = null;
let isRestoring = false;

// cloudReady: прогресс из облака уже загружен в эту вкладку. До этого момента в облако ничего не пишем,
// иначе почти пустой localStorage нового устройства мог бы затереть сохранённую историю.
let cloudReady = false;
// Последнее известное состояние облака: { ключ: значение }
let cloudState = {};

// Временное хранилище в памяти для гостей (сбрасывается при перезагрузке страницы)
const guestMemory = new Map();

const nativeGetItem = Storage.prototype.getItem;
const nativeSetItem = Storage.prototype.setItem;
const nativeRemoveItem = Storage.prototype.removeItem;
const nativeClear = Storage.prototype.clear;

const originalGetItem = nativeGetItem.bind(window.localStorage);
const originalSetItem = nativeSetItem.bind(window.localStorage);
const originalRemoveItem = nativeRemoveItem.bind(window.localStorage);
const originalClear = nativeClear.bind(window.localStorage);

// Старая версия присваивала localStorage.setItem = ...; Firefox сохранял это как обычные записи — убираем их
["getItem", "setItem", "removeItem", "clear"].forEach((k) => originalRemoveItem(k));

// Ключи, которые сохраняются даже после выхода из аккаунта (служебные Firebase и тема)
function isPreservedKey(key) {
  if (!key) return true;
  return key.startsWith("firebase:") || /theme/i.test(key);
}

// Ключи, которые не отправляются в Firestore и не перезаписываются из облака
function isCloudExcludedKey(key) {
  return isPreservedKey(key) || !key.startsWith("sat_") || LOCAL_ONLY_KEYS.has(key);
}

function writeAuthUiCache(email) {
  const clean = (email || "").trim();
  if (!clean) {
    originalRemoveItem(AUTH_UI_CACHE_KEY);
    return;
  }
  try {
    originalSetItem(AUTH_UI_CACHE_KEY, JSON.stringify({ email: clean, ts: Date.now() }));
  } catch (e) {}
}

// --- 1. Список несохранённых изменений ---
// Хранится в localStorage, поэтому переживает закрытие вкладки: при следующем входе
// эти изменения отправляются в облако, а не затираются старой облачной копией.
// Запись: { ts — время изменения, reset — ключ удалялся, soft — изменён до загрузки облака }
function readUnsynced(uid) {
  try {
    const saved = JSON.parse(originalGetItem(UNSYNCED_KEY) || "null");
    if (saved && saved.uid === uid && saved.keys && typeof saved.keys === "object") return saved.keys;
  } catch (e) {}
  return {};
}

function writeUnsynced(uid, keys) {
  try {
    if (Object.keys(keys).length) {
      originalSetItem(UNSYNCED_KEY, JSON.stringify({ uid, keys }));
    } else {
      originalRemoveItem(UNSYNCED_KEY);
    }
  } catch (e) {}
}

function markUnsynced(key, removed = false) {
  if (!currentUser || isRestoring) return;
  const keys = readUnsynced(currentUser.uid);
  const prev = keys[key];
  keys[key] = {
    ts: Date.now(),
    reset: removed || Boolean(prev && prev.reset),
    soft: !cloudReady && (!prev || Boolean(prev.soft))
  };
  writeUnsynced(currentUser.uid, keys);
}

function hasUnsyncedChanges() {
  return Boolean(currentUser) && Object.keys(readUnsynced(currentUser.uid)).length > 0;
}

// --- 2. Сбор, очистка и отправка прогресса ---
function collectLocalProgress() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && !isCloudExcludedKey(key)) {
      data[key] = originalGetItem(key);
    }
  }
  return data;
}

function clearSyncTimers() {
  [fastSyncTimer, importantSyncTimer, lazySyncTimer, retrySaveTimer].forEach((t) => {
    if (t) clearTimeout(t);
  });
  fastSyncTimer = importantSyncTimer = lazySyncTimer = retrySaveTimer = null;
}

function clearLocalProgress(preserveAuthUiCache = false) {
  isRestoring = true;
  const keysToRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || isPreservedKey(key)) continue;
    if (preserveAuthUiCache && key === AUTH_UI_CACHE_KEY) continue;
    keysToRemove.push(key);
  }
  keysToRemove.forEach((k) => originalRemoveItem(k));
  guestMemory.clear();
  cloudState = {};
  cloudReady = false;
  clearSyncTimers();
  isRestoring = false;
}

function hasSavedUserProgress() {
  const progressKeys = [
    "sat_question_bank_history_v1",
    "sat_vocab_progress_v1",
    "sat_vocab_custom_v1",
    "sat_vocab_match_best_v1",
    "sat_vocab_blitz_best_v1",
    "sat_daily_plan_v1",
    "sat_custom_study_plan_v1",
    "sat_profile_v1"
  ];
  return progressKeys.some((k) => originalGetItem(k) !== null);
}

// Только ключи, которые отличаются от облака; null = ключ удалён пользователем
function collectChanges() {
  const local = collectLocalProgress();
  const changes = {};
  Object.keys(local).forEach((k) => {
    if (local[k] !== cloudState[k]) changes[k] = local[k];
  });
  Object.entries(readUnsynced(currentUser.uid)).forEach(([k, entry]) => {
    if (entry.reset && !(k in local)) changes[k] = null;
  });
  return changes;
}

async function pushChanges(createDoc) {
  const user = currentUser;
  const changes = collectChanges();
  const keys = Object.keys(changes);
  clearSyncTimers();

  if (keys.length || createDoc) {
    const storage = {};
    keys.forEach((k) => {
      storage[k] = changes[k] === null ? deleteField() : changes[k];
    });
    try {
      await setDoc(
        doc(db, "users", user.uid),
        { email: user.email, updatedAt: new Date().toISOString(), storage },
        { merge: true }
      );
    } catch (err) {
      console.error("Cloud sync save error:", err);
      if (currentUser === user && !retrySaveTimer) {
        retrySaveTimer = setTimeout(() => {
          retrySaveTimer = null;
          saveProgressToCloud();
        }, retrySaveDelayMs);
        retrySaveDelayMs = Math.min(retrySaveDelayMs * 2, 900000);
      }
      return false;
    }
    if (currentUser !== user || !cloudReady) return true;
    retrySaveDelayMs = 60000;
    keys.forEach((k) => {
      if (changes[k] === null) delete cloudState[k];
      else cloudState[k] = changes[k];
    });
  }

  // Снимаем отметку только с того, что действительно сохранено (во время отправки могли появиться новые ответы)
  const unsynced = readUnsynced(user.uid);
  Object.keys(unsynced).forEach((k) => {
    if ((originalGetItem(k) ?? null) === (cloudState[k] ?? null)) delete unsynced[k];
  });
  writeUnsynced(user.uid, unsynced);
  return true;
}

// Возвращает true, если несохранённых изменений не осталось или они успешно отправлены
async function saveProgressToCloud(createDoc = false) {
  if (!currentUser || isRestoring) return true;
  if (!cloudReady) return !hasUnsyncedChanges();
  if (saveInFlight) {
    await saveInFlight;
    return saveProgressToCloud(createDoc);
  }
  saveInFlight = pushChanges(createDoc);
  try {
    return await saveInFlight;
  } finally {
    saveInFlight = null;
  }
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(false), ms))]);
}

function scheduleCloudSync(key = "") {
  if (!currentUser || isRestoring || !cloudReady) return;
  if (key && isCloudExcludedKey(key)) return;

  if (FAST_SYNC_KEYS.has(key)) {
    if (fastSyncTimer) clearTimeout(fastSyncTimer);
    fastSyncTimer = setTimeout(() => {
      fastSyncTimer = null;
      saveProgressToCloud();
    }, FAST_SYNC_DELAY_MS);
    return;
  }

  if (LOW_PRIORITY_KEYS.has(key)) {
    // Для 10-секундного таймера не сбрасываем и не форсируем запись — копим до 3 минут
    if (!lazySyncTimer && !importantSyncTimer && !fastSyncTimer) {
      lazySyncTimer = setTimeout(() => {
        lazySyncTimer = null;
        saveProgressToCloud();
      }, LAZY_SYNC_DELAY_MS);
    }
    return;
  }

  // Для ответов и словаря — объединяем быстрые клики в 1 запись через 15 сек
  if (importantSyncTimer) clearTimeout(importantSyncTimer);
  importantSyncTimer = setTimeout(() => {
    importantSyncTimer = null;
    saveProgressToCloud();
  }, IMPORTANT_SYNC_DELAY_MS);
}

window.syncCloudProgressNow = () => saveProgressToCloud();

// Сохранение при сворачивании вкладки / уходе со страницы.
// Если браузер не успеет отправить запрос, изменения останутся в списке несохранённых и уйдут при следующем визите.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && hasUnsyncedChanges()) {
    saveProgressToCloud();
  }
});

window.addEventListener("pagehide", () => {
  if (hasUnsyncedChanges()) {
    saveProgressToCloud();
  }
});

// Перехватываем localStorage через Storage.prototype (присваивание localStorage.setItem = ... не работает в Firefox):
// — если пользователь вошёл в аккаунт: сохраняем в localStorage + умная синхронизация с облаком
// — если пользователь не вошёл (гость): держим прогресс только в RAM до перезагрузки страницы
function isGuestKey(key) {
  return authReady && !currentUser && !isCloudExcludedKey(key);
}

Storage.prototype.getItem = function (key) {
  if (this !== window.localStorage) return nativeGetItem.call(this, key);
  const k = String(key);
  if (isGuestKey(k)) {
    return guestMemory.has(k) ? guestMemory.get(k) : null;
  }
  return originalGetItem(k);
};

Storage.prototype.setItem = function (key, value) {
  if (this !== window.localStorage) return nativeSetItem.call(this, key, value);
  const k = String(key);
  const next = String(value);
  if (isGuestKey(k)) {
    guestMemory.set(k, next);
    return;
  }
  const prev = originalGetItem(k);
  originalSetItem(k, next);
  if (!isCloudExcludedKey(k) && prev !== next) {
    markUnsynced(k);
    scheduleCloudSync(k);
  }
};

Storage.prototype.removeItem = function (key) {
  if (this !== window.localStorage) return nativeRemoveItem.call(this, key);
  const k = String(key);
  if (isGuestKey(k)) {
    guestMemory.delete(k);
    return;
  }
  const hadKey = originalGetItem(k) !== null;
  originalRemoveItem(k);
  if (!isCloudExcludedKey(k) && hadKey) {
    markUnsynced(k, true);
    scheduleCloudSync(k);
  }
};

Storage.prototype.clear = function () {
  if (this !== window.localStorage) return nativeClear.call(this);
  if (authReady && !currentUser) {
    guestMemory.clear();
    return;
  }
  originalClear();
};

// --- 3. Объединение локального прогресса с облачным при входе ---
function mergeProgress(key, cloudVal, localVal) {
  try {
    const cloud = JSON.parse(cloudVal);
    const local = JSON.parse(localVal);
    if (key === "sat_question_bank_history_v1") {
      const questions = { ...cloud.questions };
      Object.entries(local.questions || {}).forEach(([id, rec]) => {
        const other = questions[id];
        if (!other || (rec.updatedAt || 0) > (other.updatedAt || 0)) questions[id] = rec;
      });
      return JSON.stringify({ ...cloud, questions });
    }
    if (key === "sat_vocab_progress_v1") {
      return JSON.stringify({ ...cloud, ...local });
    }
  } catch (e) {}
  return null;
}

// Какое значение должно остаться после входа (undefined = ключа нет)
function resolveValue(key, cloudVal, localVal, entry, cloudTs) {
  if (!entry) return cloudVal;
  if (localVal === undefined) {
    return entry.reset && !entry.soft && entry.ts >= cloudTs ? undefined : cloudVal;
  }
  if (cloudVal === undefined) return localVal;
  if (!entry.soft && entry.ts >= cloudTs && (entry.reset || key !== "sat_question_bank_history_v1")) {
    return localVal;
  }
  return mergeProgress(key, cloudVal, localVal) ?? cloudVal;
}

async function syncOnLogin(user) {
  writeAuthUiCache(user.email);
  const alreadySynced = sessionStorage.getItem("sat_synced_uid") === user.uid;

  // Если в этой вкладке уже синхронизировались — не тратим лишнее чтение Firestore при перезагрузке
  if (alreadySynced) {
    cloudState = collectLocalProgress();
    const pending = Object.keys(readUnsynced(user.uid));
    pending.forEach((k) => delete cloudState[k]);
    cloudReady = true;
    if (pending.length) await saveProgressToCloud();
    return;
  }

  const snap = await getDoc(doc(db, "users", user.uid));
  if (currentUser !== user) return;
  const unsynced = readUnsynced(user.uid);

  if (snap.exists() && snap.data().storage) {
    const cloud = {};
    Object.entries(snap.data().storage).forEach(([k, v]) => {
      if (!isCloudExcludedKey(k) && typeof v === "string") cloud[k] = v;
    });
    const cloudTs = Date.parse(snap.data().updatedAt) || 0;
    const local = collectLocalProgress();
    const stillUnsynced = {};
    let changed = false;

    isRestoring = true;
    try {
      new Set([...Object.keys(local), ...Object.keys(cloud), ...Object.keys(unsynced)]).forEach((k) => {
        const target = resolveValue(k, cloud[k], local[k], unsynced[k], cloudTs);
        if (target !== cloud[k]) {
          stillUnsynced[k] = { ts: unsynced[k].ts, reset: Boolean(unsynced[k].reset), soft: false };
        }
        if (target === local[k]) return;
        if (target === undefined) originalRemoveItem(k);
        else originalSetItem(k, target);
        changed = true;
      });
    } finally {
      isRestoring = false;
    }

    guestMemory.clear();
    writeAuthUiCache(user.email);
    writeUnsynced(user.uid, stillUnsynced);
    cloudState = cloud;
    cloudReady = true;
    sessionStorage.setItem("sat_synced_uid", user.uid);

    if (Object.keys(stillUnsynced).length) {
      await withTimeout(saveProgressToCloud(), 8000);
    }
    if (changed) {
      window.location.reload();
    }
  } else {
    // Новый аккаунт — начинаем с чистого прогресса и создаём запись в облаке
    // (кроме случая, когда первое сохранение этого же аккаунта не дошло до облака)
    const keepLocal = Object.values(unsynced).some((entry) => !entry.soft);
    if (!keepLocal) clearLocalProgress(true);
    writeAuthUiCache(user.email);
    cloudState = {};
    cloudReady = true;
    sessionStorage.setItem("sat_synced_uid", user.uid);
    await saveProgressToCloud(true);
  }
}

// Если облако недоступно при входе — повторяем попытку, но не посреди теста (после загрузки страница обновляется)
async function syncOnLoginWithRetry(user, delayMs = 5000) {
  if (currentUser !== user || cloudReady) return;
  const testScreen = document.getElementById("test-screen");
  const isTesting = delayMs > 5000 && testScreen && !testScreen.classList.contains("hidden");
  let nextDelay = delayMs;
  if (!isTesting) {
    try {
      await syncOnLogin(user);
      return;
    } catch (err) {
      console.error("Cloud sync load error:", err);
      nextDelay = Math.min(delayMs * 2, 120000);
    }
  }
  setTimeout(() => syncOnLoginWithRetry(user, nextDelay), delayMs);
}

// --- 4. Интерфейс (кнопка + модальное окно) ---
function createAuthUI() {
  const widget = document.createElement("div");
  widget.id = "auth-widget";
  document.body.appendChild(widget);

  const overlay = document.createElement("div");
  overlay.id = "auth-modal-overlay";
  overlay.innerHTML = `
    <div class="auth-modal">
      <button class="auth-close" id="auth-close-btn" aria-label="Close">×</button>
      <h2 id="auth-title">Sign In</h2>
      <p class="auth-subtitle" id="auth-subtitle">Sync your SAT progress across devices</p>

      <div class="auth-tabs" id="auth-tabs">
        <button class="auth-tab active" data-mode="login">Sign In</button>
        <button class="auth-tab" data-mode="register">Sign Up</button>
      </div>

      <form id="auth-form">
        <div class="auth-field">
          <label for="auth-email">Email</label>
          <input type="email" id="auth-email" required placeholder="you@example.com" />
        </div>
        <div class="auth-field" id="auth-password-wrap">
          <label for="auth-password">Password</label>
          <input type="password" id="auth-password" minlength="6" required placeholder="Min. 6 characters" />
        </div>
        <button type="submit" class="auth-submit" id="auth-submit-btn">Sign In</button>
      </form>

      <div id="auth-google-section">
        <div class="auth-divider"><span>or</span></div>
        <button type="button" class="auth-google-btn" id="auth-google-btn">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          </svg>
          <span>Continue with Google</span>
        </button>
      </div>

      <button type="button" class="auth-link" id="auth-forgot-btn">Forgot Password?</button>
      <div class="auth-message" id="auth-message"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  let mode = "login"; // 'login' | 'register' | 'reset'
  const form = document.getElementById("auth-form");
  const title = document.getElementById("auth-title");
  const subtitle = document.getElementById("auth-subtitle");
  const tabs = document.getElementById("auth-tabs");
  const passWrap = document.getElementById("auth-password-wrap");
  const passInput = document.getElementById("auth-password");
  const emailInput = document.getElementById("auth-email");
  const submitBtn = document.getElementById("auth-submit-btn");
  const googleSection = document.getElementById("auth-google-section");
  const googleBtn = document.getElementById("auth-google-btn");
  const forgotBtn = document.getElementById("auth-forgot-btn");
  const msgBox = document.getElementById("auth-message");

  function showMsg(text, type) {
    msgBox.textContent = text;
    msgBox.className = `auth-message ${type}`;
  }

  function clearMsg() {
    msgBox.textContent = "";
    msgBox.className = "auth-message";
  }

  function setMode(newMode) {
    mode = newMode;
    clearMsg();
    document.querySelectorAll(".auth-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.mode === mode);
    });

    if (mode === "login") {
      tabs.style.display = "flex";
      passWrap.style.display = "block";
      passInput.required = true;
      googleSection.style.display = "block";
      forgotBtn.style.display = "inline-block";
      title.textContent = "Sign In";
      subtitle.textContent = "Sync your SAT progress across devices";
      submitBtn.textContent = "Sign In";
      forgotBtn.textContent = "Forgot Password?";
    } else if (mode === "register") {
      tabs.style.display = "flex";
      passWrap.style.display = "block";
      passInput.required = true;
      googleSection.style.display = "block";
      forgotBtn.style.display = "none";
      title.textContent = "Create Account";
      subtitle.textContent = "Save your tests, dashboard & vocabulary";
      submitBtn.textContent = "Create Account";
    } else {
      tabs.style.display = "none";
      passWrap.style.display = "none";
      passInput.required = false;
      googleSection.style.display = "none";
      forgotBtn.style.display = "inline-block";
      title.textContent = "Reset Password";
      subtitle.textContent = "Enter your email to receive a reset link";
      submitBtn.textContent = "Send Reset Email";
      forgotBtn.textContent = "← Back to Sign In";
    }
  }

  tabs.addEventListener("click", (e) => {
    if (e.target.classList.contains("auth-tab")) {
      setMode(e.target.dataset.mode);
    }
  });

  forgotBtn.addEventListener("click", () => {
    setMode(mode === "reset" ? "login" : "reset");
  });

  document.getElementById("auth-close-btn").addEventListener("click", () => {
    overlay.classList.remove("open");
  });

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.classList.remove("open");
  });

  googleBtn.addEventListener("click", async () => {
    clearMsg();
    googleBtn.disabled = true;
    try {
      await signInWithPopup(auth, googleProvider);
      overlay.classList.remove("open");
    } catch (err) {
      if (err.code !== "auth/popup-closed-by-user") {
        const cleanErr = err.code ? err.code.replace("auth/", "").replaceAll("-", " ") : err.message;
        showMsg(`Error: ${cleanErr}`, "error");
      }
    } finally {
      googleBtn.disabled = false;
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearMsg();
    const email = emailInput.value.trim();
    const password = passInput.value;

    submitBtn.disabled = true;
    try {
      if (mode === "login") {
        await signInWithEmailAndPassword(auth, email, password);
        overlay.classList.remove("open");
      } else if (mode === "register") {
        await createUserWithEmailAndPassword(auth, email, password);
        overlay.classList.remove("open");
      } else if (mode === "reset") {
        await sendPasswordResetEmail(auth, email);
        showMsg("Reset link sent! Check your inbox (and Spam folder).", "success");
      }
    } catch (err) {
      const cleanErr = err.code ? err.code.replace("auth/", "").replaceAll("-", " ") : err.message;
      showMsg(`Error: ${cleanErr}`, "error");
    } finally {
      submitBtn.disabled = false;
    }
  });

  window.openAuthModal = (initialMode = "login") => {
    setMode(initialMode);
    overlay.classList.add("open");
  };
}

function renderAuthWidget(user) {
  const widget = document.getElementById("auth-widget");
  if (!widget) return;

  if (user) {
    widget.innerHTML = `
      <div class="auth-user-pill" title="Open Profile">
        <span class="auth-sync-dot"></span>
        <span>${user.email}</span>
      </div>
      <button class="auth-btn secondary" id="auth-logout-btn">Sign Out</button>
    `;
    document.getElementById("auth-logout-btn").addEventListener("click", async () => {
      clearSyncTimers();
      const saved = await withTimeout(saveProgressToCloud(), 8000);
      if (
        !saved &&
        !window.confirm("Your latest progress could not be saved to the cloud. Sign out anyway and lose it?")
      ) {
        writeAuthUiCache(user.email);
        scheduleCloudSync();
        return;
      }
      clearLocalProgress(false);
      sessionStorage.removeItem("sat_synced_uid");
      await signOut(auth);
      window.location.reload();
    });
  } else {
    widget.innerHTML = `<button class="auth-btn" id="auth-open-btn">Sign In / Sync</button>`;
    document.getElementById("auth-open-btn").addEventListener("click", () => {
      window.openAuthModal("login");
    });
  }
}

// --- 5. Запуск ---
document.addEventListener("DOMContentLoaded", () => {
  createAuthUI();

  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    authReady = true;
    cloudReady = false;
    cloudState = {};
    writeAuthUiCache(user ? user.email : "");
    renderAuthWidget(user);
    window.dispatchEvent(new CustomEvent("sat:auth-changed", { detail: { email: user ? user.email : "" } }));

    if (user) {
      await syncOnLoginWithRetry(user);
    } else {
      sessionStorage.removeItem("sat_synced_uid");
      const hadProgress = hasSavedUserProgress();
      clearLocalProgress(false);
      if (hadProgress) {
        window.location.reload();
      }
    }
  });
});
