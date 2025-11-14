// firebase.js
import { getAuth as getAuthClient } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";

import {
  getAuth, setPersistence, browserLocalPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

import {
  getFirestore, doc, getDoc, setDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

import {
  getFunctions, httpsCallable, /* connectFunctionsEmulator */
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-functions.js";

/* ================== Config ================== */
const firebaseConfig = {
  apiKey: "AIzaSyD1vKs3CSDUbvU3XaFHzX_hmdq05ga2TUE",
  authDomain: "erpj-3f6b7.firebaseapp.com",
  databaseURL: "https://erpj-3f6b7-default-rtdb.firebaseio.com",
  projectId: "erpj-3f6b7",
  storageBucket: "erpj-3f6b7.firebasestorage.app",
  messagingSenderId: "277321931724",
  appId: "1:277321931724:web:52b2aa01f80ac816109b69",
  measurementId: "G-5RDMCHLT2T"
};

// ⚠️ CAMBIA ESTA URL por la de tu despliegue (login):
// Ej: https://tu-app.netlify.app  ó  https://erpj-3f6b7.web.app
const RESET_URL = "https://erpj-3f6b7.web.app";

/* ================== Inicialización ================== */
export const app  = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});

export const db       = getFirestore(app);
// Usa la MISMA región que en Cloud Functions
export const functions = getFunctions(app, "us-central1");

// Emulador (opcional en local)
// connectFunctionsEmulator(functions, "127.0.0.1", 5001);

/* ================== Auth Helpers ================== */
export const Auth = {
  signIn: (email, pass) => signInWithEmailAndPassword(auth, email, pass),
  signUp: (email, pass) => createUserWithEmailAndPassword(auth, email, pass),
  reset: async (email) => {
    auth.useDeviceLanguage?.();
    const actionCodeSettings = { url: RESET_URL, handleCodeInApp: false };
    try {
      return await sendPasswordResetEmail(auth, email, actionCodeSettings);
    } catch (ex) {
      // Tratamiento suave: user-not-found no debe filtrar si existe o no
      if (ex?.code === "auth/user-not-found") return "sent-neutro";
      throw ex;
    }
  },
};

/* ================== Firestore Helpers usados por otras vistas ================== */
export async function ensureUserDoc(user, plainPassword = null) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    await setDoc(ref, {
      email: user.email ?? "",
      displayName: user.displayName ?? "",
      phone: user.phoneNumber ?? "",
      role: "usuario",
      address: "",
      zone: "",
      notif: { push: true, email: true },
      active: true,
      status: "activo",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      // ❌ No guardar contraseñas reales en producción: solo educativo
      password: plainPassword ?? "NO-GUARDADA"
    });
  } else {
    await updateDoc(ref, {
      updatedAt: serverTimestamp(),
      ...(plainPassword ? { password: plainPassword } : {})
    });
  }
  return ref;
}

export async function getUserDoc(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
}

export async function updateUserDoc(uid, data) {
  return updateDoc(doc(db, "users", uid), { ...data, updatedAt: serverTimestamp() });
}

/** Redirige a login si no hay sesión (se usa en dashboard/rutas/recursos) */
export function guardAuth(redirect = "./index.html") {
  return new Promise(resolve => {
    onAuthStateChanged(auth, (user) => {
      if (!user) { window.location.href = redirect; return; }
      resolve(user);
    });
  });
}

/* ================== Cloud Functions Callables ================== */
/** Invita/crea usuario (o actualiza si existe) vía callable */
export async function inviteUser(payload) {
  const callable = httpsCallable(functions, "inviteUser");
  const res = await callable(payload);
  return res.data; // { ok, uid, email, role, existed }
}

/* ================== Re-exports mínimos usados en las vistas ================== */
export { onAuthStateChanged, signOut, httpsCallable };



// Llama a la HTTP solo en dev (localhost). En prod sigue usando el callable.
export async function inviteUserDev(payload) {
  const isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (!isLocal) return inviteUser(payload); // usa el callable normal

  const idToken = await getAuthClient().currentUser?.getIdToken?.();
  const resp = await fetch("https://us-central1-erpj-3f6b7.cloudfunctions.net/inviteUserHttp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idToken ? { "Authorization": `Bearer ${idToken}` } : {})
    },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return await resp.json();  // { ok, uid, ... }
}
