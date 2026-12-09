// ============================================
// Writing editor — a document on the left, help on the right.
// Review runs by itself; Rewrite, Humanize and Translate give results on the first click.
// ============================================

"use client";

import React from "react";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { LoginPrompt } from "@/components/LoginPrompt";
import { useAuth } from "@/contexts/AuthContext";
import { EditorApp } from "@/components/editor/EditorApp";
import "./editor.css";

export default function WritingPage() {
  const { isAuthenticated, isLoading, signIn, isSigningIn } = useAuth();

  if (isLoading) {
    return <div className="yg" aria-busy="true" />;
  }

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

  return <EditorApp />;
}
