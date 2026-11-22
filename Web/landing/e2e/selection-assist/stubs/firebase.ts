// Harness stand-in for src/lib/firebase.ts: no Firebase project is contacted.
export const auth = { currentUser: null } as unknown as import("firebase/auth").Auth;
export const getFirebaseAuth = () => auth;
export const getFirebaseApp = () => ({});
export const getGoogleProvider = () => ({});
export const isDevelopment = () => true;
