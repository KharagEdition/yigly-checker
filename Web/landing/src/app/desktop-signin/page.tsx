"use client";

// ============================================
// /desktop-signin — sign-in for Yigly Desktop (docs/desktop/DESKTOP-DESIGN.md).
// The app opens /desktop-signin?port=<port>&state=<state> in the default browser and listens on
// 127.0.0.1:<port>. Once signed in here (Google or email, same as the site), the page shows the
// account and, only after the user clicks "Sign in to Yigly Desktop", POSTs the Firebase ID token
// with the same state to http://127.0.0.1:<port>/callback (form body, never the URL); the app
// exchanges it at POST /v1/auth/login like the mobile apps. Nothing is sent anywhere else.
// ============================================

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { LoginPrompt } from "@/components/LoginPrompt";
import { DesktopHandoff } from "@/components/DesktopHandoff";
import { useAuth } from "@/contexts/AuthContext";
import { auth } from "@/lib/firebase";
import { loopbackTarget } from "@/lib/desktop-signin";

function DesktopSignIn() {
  const params = useSearchParams();
  const port = params.get("port");
  const state = params.get("state");
  const target = useMemo(() => loopbackTarget(port, state), [port, state]);
  const { signIn, signOut, isSigningIn } = useAuth();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  return (
    <div className="min-h-screen bg-background">
      <NavBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        {!target ? (
          <p className="text-center">Open this page from Yigly Desktop: click “Sign in with your browser” in the app.</p>
        ) : !user ? (
          <>
            <p className="text-center mb-6">Sign in to use Yigly in every app on this computer.</p>
            <LoginPrompt onSignIn={signIn} isLoading={isSigningIn} />
          </>
        ) : (
          <DesktopHandoff
            target={target}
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

export default function DesktopSignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" aria-busy="true" />}>
      <DesktopSignIn />
    </Suspense>
  );
}
