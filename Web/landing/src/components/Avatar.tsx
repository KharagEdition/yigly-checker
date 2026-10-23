"use client";

import React, { useState, useEffect } from "react";
import NextImage from "next/image";
import { User } from "lucide-react";

interface AvatarProps {
  src?: string | null;
  alt?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CONFIG = {
  sm: { container: "w-6 h-6", icon: 12, image: 24 },
  md: { container: "w-8 h-8", icon: 16, image: 32 },
  lg: { container: "w-10 h-10", icon: 20, image: 40 },
  xl: { container: "w-12 h-12", icon: 24, image: 48 },
} as const;

type SizeKey = keyof typeof SIZE_CONFIG;

export function Avatar({
  src,
  alt = "User avatar",
  size = "md" as SizeKey,
  className = "",
}: AvatarProps) {
  const [imageStatus, setImageStatus] = useState<"loading" | "loaded" | "error">(
    "loading"
  );

  useEffect(() => {
    // Reset status when src changes
    setImageStatus("loading");

    if (!src) {
      setImageStatus("error");
      return;
    }

    // Preload image to determine if it can be loaded
    const img = new Image();

    const handleLoad = () => setImageStatus("loaded");
    const handleError = () => setImageStatus("error");

    img.addEventListener("load", handleLoad);
    img.addEventListener("error", handleError);
    img.src = src;

    return () => {
      img.removeEventListener("load", handleLoad);
      img.removeEventListener("error", handleError);
    };
  }, [src]);

  // Show fallback icon for missing or failed images
  if (!src || imageStatus === "error") {
    const config = SIZE_CONFIG[size];
    return (
      <div
        className={`${config.container} rounded-full bg-primary flex items-center justify-center ${className}`}
        aria-label={alt}
      >
        <User size={config.icon} className="text-on-primary" />
      </div>
    );
  }

  // Show loading skeleton
  if (imageStatus === "loading") {
    const config = SIZE_CONFIG[size];
    return (
      <div
        className={`${config.container} rounded-full bg-surface-elevated animate-pulse ${className}`}
        aria-label="Loading avatar"
      />
    );
  }

  // Render loaded image
  const config = SIZE_CONFIG[size];
  return (
    <div className={`${config.container} rounded-full overflow-hidden ${className}`}>
      <NextImage
        src={src}
        alt={alt}
        width={config.image}
        height={config.image}
        className="object-cover"
        unoptimized
      />
    </div>
  );
}
