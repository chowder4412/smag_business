import { getApp, getApps, initializeApp } from "firebase/app";
import * as FirebaseAuth from "firebase/auth";
import { createUserWithEmailAndPassword, getAuth, initializeAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, type Auth, type Persistence, type User } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY!,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN!,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID!,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET!,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID!,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID!
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Web-only App Check via reCAPTCHA Enterprise when explicitly configured.
// Note: Native mobile App Check requires Play Integrity / App Attest via native SDK;
// never initialize web ReCaptchaEnterpriseProvider on React Native or pass a debug token as a site key.
if (Platform.OS === "web" && process.env.EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_KEY) {
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(process.env.EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_KEY),
      isTokenAutoRefreshEnabled: true
    });
  } catch { /* already initialized on hot reload */ }
}

function createAuth(): Auth {
  if (Platform.OS !== "web") {
    const getRNPersistence = (
      FirebaseAuth as unknown as {
        getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
      }
    ).getReactNativePersistence;
    if (typeof getRNPersistence === "function") {
      try {
        return initializeAuth(app, {
          persistence: getRNPersistence(AsyncStorage)
        });
      } catch {
        // Already initialized on hot reload — fall through to getAuth(app)
      }
    }
  }
  return getAuth(app);
}

export const auth = createAuth();
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, "us-central1");

export async function uploadKycFile(uriOrBlob: string | Blob, storagePath: string): Promise<string> {
  const fileRef = ref(storage, storagePath);
  if (typeof uriOrBlob === "string") {
    const response = await fetch(uriOrBlob);
    const blob = await response.blob();
    await uploadBytes(fileRef, blob, { contentType: "image/jpeg" });
  } else {
    await uploadBytes(fileRef, uriOrBlob);
  }
  return await getDownloadURL(fileRef);
}

export async function businessSignIn(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function businessSignUp(email: string, password: string): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function businessSignOut(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthState(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export function getCurrentUser() {
  return auth.currentUser;
}

export async function checkAppVersion(): Promise<void> {
  if (!functions) return;
  try {
    const currentVersion = Constants.expoConfig?.version ?? "1.0.0";
    const fn = httpsCallable<{ version: string }, { supported: boolean; minVersion: string }>(functions, "checkAppVersion");
    const { data } = await fn({ version: currentVersion });
    if (!data.supported) {
      throw new Error(`This version of Smag Business is no longer supported. Please update to version ${data.minVersion} or later.`);
    }
  } catch (err: unknown) {
    const msg = (err as Error).message ?? "";
    // Only throw if it's a version error, not a network/functions error
    if (msg.includes("no longer supported")) throw err;
  }
}
