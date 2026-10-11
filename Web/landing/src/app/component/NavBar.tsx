"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import Image from "next/image";
import { AuthButton } from "@/components/AuthButton";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function NavBar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <nav className="bg-surface-elevated border-b border-border fixed w-full z-50 backdrop-blur-sm bg-opacity-80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <Link href="/" className="flex-shrink-0 flex items-center group">
              <div className="w-9 h-9 rounded-lg overflow-hidden mr-3 transition-transform group-hover:scale-105">
                <Image
                  src="/app-icon.png"
                  alt="Yigly Checker"
                  width={36}
                  height={36}
                  className="object-contain"
                />
              </div>
              <span className="text-xl font-semibold text-foreground tracking-tight">
                Yigly Checker
              </span>
            </Link>
          </div>

          <div className="hidden md:flex items-center space-x-1">
            <Link
              href="/#features"
              className="px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
            >
              Features
            </Link>
            <Link
              href="/#how-it-works"
              className="px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
            >
              How It Works
            </Link>
            <Link
              href="/#pricing"
              className="px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
            >
              Pricing
            </Link>
            <Link
              href="/#mobile"
              className="px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
            >
              Mobile App
            </Link>
            <Link
              href="/#contact"
              className="px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
            >
              Contact
            </Link>
            <Link
              href="/writing"
              className="ml-2 px-4 py-2 text-sm font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
            >
              Writing
            </Link>
            <ThemeToggle className="ml-1" />
            <div className="ml-2">
              <AuthButton />
            </div>
          </div>

          <div className="md:hidden flex items-center gap-2">
            <ThemeToggle />
            <div className="md:hidden">
              <AuthButton variant="compact" />
            </div>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="inline-flex items-center justify-center p-2 rounded-md text-foreground-secondary hover:text-foreground hover:bg-interactive-hover transition-all"
              aria-label="Toggle menu"
            >
              <svg
                className="h-6 w-6"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                {isMenuOpen ? (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                ) : (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                )}
              </svg>
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="md:hidden bg-surface-elevated border-t border-border"
        >
          <div className="px-4 py-3 space-y-1">
            <Link
              href="/#features"
              className="block px-4 py-2 text-base font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
              onClick={() => setIsMenuOpen(false)}
            >
              Features
            </Link>
            <Link
              href="/#how-it-works"
              className="block px-4 py-2 text-base font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
              onClick={() => setIsMenuOpen(false)}
            >
              How It Works
            </Link>
            <Link
              href="/#pricing"
              className="block px-4 py-2 text-base font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
              onClick={() => setIsMenuOpen(false)}
            >
              Pricing
            </Link>
            <Link
              href="/#mobile"
              className="block px-4 py-2 text-base font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
              onClick={() => setIsMenuOpen(false)}
            >
              Mobile App
            </Link>
            <Link
              href="/#contact"
              className="block px-4 py-2 text-base font-medium text-foreground-secondary hover:text-foreground hover:bg-interactive-hover rounded-md transition-all"
              onClick={() => setIsMenuOpen(false)}
            >
              Contact
            </Link>
            <Link
              href="/writing"
              className="block px-4 py-2 text-base font-medium bg-primary text-on-primary hover:bg-primary-hover rounded-md transition-colors text-center mt-2"
              onClick={() => setIsMenuOpen(false)}
            >
              Writing Assistant
            </Link>
          </div>
        </motion.div>
      )}
    </nav>
  );
}
