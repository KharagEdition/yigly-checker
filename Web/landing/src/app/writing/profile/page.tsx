"use client";

// ============================================
// /writing/profile — Profile & plan (signed in only).
// ============================================

import React from "react";
import NavBar from "../../component/NavBar";
import Footer from "../../component/Footer";
import { LoginPrompt } from "@/components/LoginPrompt";
import { useAuth } from "@/contexts/AuthContext";
import { ProfilePage } from "@/components/profile/ProfilePage";
import "./profile.css";

export default function ProfileRoute() {
  const { isAuthenticated, isLoading, signIn, isSigningIn } = useAuth();

  if (isLoading) return <div className="pf" aria-busy="true" />;

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background">
        <NavBar />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <LoginPrompt onSignIn={signIn} isLoading={isSigningIn} />
        </main>
        <Footer />
      </div>
    );
  }

  return <ProfilePage />;
}
