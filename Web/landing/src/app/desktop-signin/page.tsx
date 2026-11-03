"use client";

// ============================================
// /desktop-signin — sign-in for Yigly Desktop (docs/desktop/DESKTOP-DESIGN.md).
// The app opens /desktop-signin?port=<port>&state=<state> in the default browser and listens on
// 127.0.0.1:<port>. Once signed in here (Google or email, same as the site), the Firebase ID token
// goes back to http://127.0.0.1:<port>/callback with the same state; the app exchanges it at
// POST /v1/auth/login like the mobile apps. Nothing is sent anywhere else.
// ============================================

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { LoginPrompt } from "@/components/LoginPrompt";
import { useAuth } from "@/contexts/AuthContext";
import { auth } from "@/lib/firebase";
import { loopbackTarget } from "@/lib/desktop-signin";

function DesktopSignIn() {
  const params = useSearchParams();
  const target = loopbackTarget(params.get("port"), params.get("state"));
  const { signIn, isSigningIn } = useAuth();
  const [status, setStatus] = useState<"waiting" | "sending" | "done">("waiting");

  useEffect(() => {
    if (!target) return;
    return onAuthStateChanged(auth, async (user) => {
      if (!user) return;
      setStatus("sending");
      const token = await user.getIdToken(true);
      setStatus("done");
      window.location.replace(`${target}&firebaseToken=${encodeURIComponent(token)}`);
    });
  }, [target]);

  return (
    <div className="min-h-screen bg-background">
      <NavBar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        {!target ? (
          <p className="text-center">Open this page from Yigly Desktop: click “Sign in with your browser” in the app.</p>
        ) : status === "waiting" ? (
          <>
            <p className="text-center mb-6">Sign in to use Yigly in every app on this computer.</p>
            <LoginPrompt onSignIn={signIn} isLoading={isSigningIn} />
          </>
        ) : (
          <p className="text-center">Signing you in to Yigly Desktop… You can close this tab when it says you&apos;re signed in.</p>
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
