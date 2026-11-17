"use client";

// ============================================
// /extension-signin — sign-in for the Yigly browser extension
// (docs/extension/BROWSER-EXTENSION-PLAN.md §6.2). The extension opens /extension-signin?state=<state>.
// Once signed in here (Google or email, same as the site), the page shows the account and, only
// after the user clicks "Sign in to the Yigly extension", sends the Firebase ID token with the same
// state to one of the fixed extension IDs in lib/extension-signin.ts (message body, never the URL).
// The extension exchanges it at POST /v1/auth/login. Nothing is sent anywhere else.
// ============================================

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { LoginPrompt } from "@/components/LoginPrompt";
import { ExtensionHandoff } from "@/components/ExtensionHandoff";
import { useAuth } from "@/contexts/AuthContext";
import { auth } from "@/lib/firebase";
import { signinState } from "@/lib/extension-signin";

function ExtensionSignIn() {
  const params = useSearchParams();
  const rawState = params.get("state");
  const state = useMemo(() => signinState(rawState), [rawState]);
  const { signIn, signOut, isSigningIn } = useAuth();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  return (
    <div className="min-h-screen bg-background">
      <NavBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        {!state ? (
          <p className="text-center">Open this page from the Yigly browser extension: click “Sign in” in the extension.</p>
        ) : !user ? (
          <>
            <p className="text-center mb-6">Sign in to use Yigly in your browser.</p>
            <LoginPrompt onSignIn={signIn} isLoading={isSigningIn} />
          </>
        ) : (
          <ExtensionHandoff
            state={state}
            account={user.email || user.displayName || "your Yigly account"}
            getToken={() => user.getIdToken(true)}
            onUseAnotherAccount={() => void signOut()}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}

export default function ExtensionSignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" aria-busy="true" />}>
      <ExtensionSignIn />
    </Suspense>
  );
}
