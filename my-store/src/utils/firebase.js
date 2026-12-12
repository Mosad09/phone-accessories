import { initializeApp, getApps } from "@firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
} from "@firebase/auth";
import { getFirestore } from "@firebase/firestore";

const firebaseConfig = {
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "my-store-6a861",
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    "1:562504670976:web:7239c138556bb7346b9de5",
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    "AIzaSyCPiBojeZPe_NGE_aqYG4We2yLD6tdzIRU",
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    "my-store-6a861.firebaseapp.com",
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "562504670976",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-FNKZB3R289",
};

// Prevent duplicate initialization
const app = !getApps().length ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);
const db = getFirestore(app);

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

// Detect in-app browsers (Instagram, Facebook, TikTok, etc.) where popups often fail
const shouldUseRedirect = () => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /FBAN|FBAV|Instagram|Line|TikTok|Snapchat|WebView|; wv\)/i.test(ua);
};

// Call once on app boot (e.g., in App.jsx / Admin entry) to finalize redirect logins cleanly
export const handleGoogleRedirectResult = async () => {
  try {
    const result = await getRedirectResult(auth);
    if (!result?.user) return null;
    const token = await result.user.getIdToken();
    return { user: result.user, token };
  } catch (error) {
    console.error("[Auth] Redirect Result Error:", error.code, error.message);
    return null;
  }
};

export const loginWithGoogle = async () => {
  try {
    if (shouldUseRedirect()) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    const result = await signInWithPopup(auth, provider);
    const token = await result.user.getIdToken();
    return { user: result.user, token };
  } catch (error) {
    if (
      error?.code === "auth/popup-blocked" ||
      error?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    console.error("[Auth] Google Sign-In Error:", error.code, error.message);
    throw error;
  }
};

export const logout = () => signOut(auth);

export { app, auth, db };
