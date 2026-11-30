// Harness stand-in for src/lib/firebase.ts: no Firebase project is contacted; a verified user.
const user = { emailVerified: true, providerData: [{ providerId: "google.com" }], reload: async () => {} };
export const auth = {
  currentUser: user,
  onAuthStateChanged: (cb: (u: unknown) => void) => {
    cb(user);
    return () => {};
  },
} as unknown as import("firebase/auth").Auth;
export const getFirebaseAuth = () => auth;
export const getFirebaseApp = () => ({});
export const getGoogleProvider = () => ({});
export const isDevelopment = () => true;
