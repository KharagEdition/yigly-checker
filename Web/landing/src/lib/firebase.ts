// ============================================
// Firebase Configuration and Initialization
// ============================================

import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { GoogleAuthProvider, getAuth, Auth } from "firebase/auth";

// Firebase configuration from environment variables
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
};

// Override authDomain for local development to fix OAuth redirect issues
// This ensures Firebase Auth handlers work correctly on localhost
if (typeof window !== "undefined" && window.location.hostname === "localhost") {
  // For localhost, use the Firebase project's default authDomain
  // Firebase will handle the OAuth callback properly
  firebaseConfig.authDomain = `${firebaseConfig.projectId}.firebaseapp.com`;
}

// Initialize Firebase app (singleton pattern)
let app: FirebaseApp | null = null;

export const getFirebaseApp = (): FirebaseApp => {
  if (!app) {
    if (getApps().length > 0) {
      app = getApps()[0];
    } else {
      if (!firebaseConfig.apiKey) {
        throw new Error(
          "Firebase configuration is missing. Please set NEXT_PUBLIC_FIREBASE_* environment variables."
        );
      }
      app = initializeApp(firebaseConfig);
    }
  }
  return app;
};

// Get Firebase Auth instance
export const getFirebaseAuth = (): Auth => {
  const app = getFirebaseApp();
  return getAuth(app);
};

// Create and configure Google Auth provider
export const getGoogleProvider = (): GoogleAuthProvider => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: "select_account",
  });
  return provider;
};

// Helper to check if we're in development
export const isDevelopment = (): boolean => {
  if (typeof window === "undefined") return false;
  return (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === ""
  );
};

// Export the auth instance for direct use
export const auth = getFirebaseAuth();
