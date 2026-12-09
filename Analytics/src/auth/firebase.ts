import type { FirebaseWebConfig } from "../config";
import type { TokenSource } from "../api/client";

export interface SignedInUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

/** The small part of Firebase Auth the app uses, so tests can swap it out. */
export interface AuthBackend extends TokenSource {
  onChange(cb: (user: SignedInUser | null) => void): () => void;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}

/**
 * Firebase Auth with Google sign-in. Loaded on demand (sample mode never downloads it). Session
 * persistence: closing the browser signs staff out, so a shared or lost laptop does not stay signed
 * in to a page that shows IPs and account data.
 */
export async function createFirebaseAuth(config: FirebaseWebConfig): Promise<AuthBackend> {
  const { initializeApp } = await import("firebase/app");
  const auth = await import("firebase/auth");
  const app = initializeApp(config, "yigly-analytics");
  const a = auth.getAuth(app);
  await auth.setPersistence(a, auth.browserSessionPersistence);
  const toUser = (u: import("firebase/auth").User | null): SignedInUser | null =>
    u ? { uid: u.uid, email: u.email, displayName: u.displayName, photoURL: u.photoURL } : null;
  return {
    onChange: (cb) => auth.onAuthStateChanged(a, (u) => cb(toUser(u))),
    async signIn() {
      const provider = new auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await auth.signInWithPopup(a, provider);
    },
    signOut: () => auth.signOut(a),
    async getToken(force) {
      const u = a.currentUser;
      return u ? u.getIdToken(force) : null;
    },
  };
}
