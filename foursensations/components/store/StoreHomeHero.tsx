"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { StaticImageData } from "next/image";
import heroPc1 from "@/assets/foursensations/banners/pc1.webp";
import heroPc2 from "@/assets/foursensations/banners/pc2.webp";
import heroPc3 from "@/assets/foursensations/banners/3.webp";
import heroPc4 from "@/assets/foursensations/banners/pc4.webp";
import heroMobile1 from "@/assets/foursensations/banners/movil1.webp";
import heroMobile2 from "@/assets/foursensations/banners/movil2.webp";
import heroMobile3 from "@/assets/foursensations/banners/movil3.webp";
import heroMobile4 from "@/assets/foursensations/banners/movil4.webp";
import {
  HOME_HERO_DESKTOP_SIZE,
  HOME_HERO_MOBILE_SIZE,
  HOME_HERO_SLIDE_COUNT,
  type HomeHeroBannerSlide,
} from "@/lib/home-content";

const DEFAULT_HERO_SLIDES: readonly {
  desktop: StaticImageData;
  mobile: StaticImageData;
  alt: string;
  href: string;
}[] = [
  {
    desktop: heroPc1,
    mobile: heroMobile1,
    alt: "Un solo spray y todo cambia. Cuatro fragancias Hair Mist.",
    href: "/categoria/cuidado-capilar?grupo=Hair%20Mist",
  },
  {
    desktop: heroPc2,
    mobile: heroMobile2,
    alt: "Rise and Shine. El toque final para un cabello ultrabrillante.",
    href: `/categoria/cuidado-capilar?grupo=${encodeURIComponent("Finalizadores y Protección")}`,
  },
  {
    desktop: heroPc3,
    mobile: heroMobile3,
    alt: "Una bomba: el pre-shampoo para los días en que tu cabello pide más.",
    href: `/categoria/cuidado-capilar?grupo=${encodeURIComponent("Pre - Shampoo")}`,
  },
  {
    desktop: heroPc4,
    mobile: heroMobile4,
    alt: "Tu nueva obsesión capilar empieza aquí.",
    href: "/categoria/cuidado-capilar",
  },
];

export type ResolvedHeroSlide = {
  desktopSrc: string;
  mobileSrc: string;
  desktopWidth: number;
  desktopHeight: number;
  mobileWidth: number;
  mobileHeight: number;
  alt: string;
  href: string;
};

/** Defaults embebidos (para admin: previsualizar lo que hay si aún no hay override). */
export function getDefaultHeroBannerSlides(): HomeHeroBannerSlide[] {
  return DEFAULT_HERO_SLIDES.slice(0, HOME_HERO_SLIDE_COUNT).map((s) => ({
    desktop: s.desktop.src,
    mobile: s.mobile.src,
    alt: s.alt,
    href: s.href,
  }));
}

export function resolveHeroSlides(overrides?: HomeHeroBannerSlide[] | null): ResolvedHeroSlide[] {
  return DEFAULT_HERO_SLIDES.slice(0, HOME_HERO_SLIDE_COUNT).map((def, i) => {
    const o = overrides?.[i];
    const desktopOverride = o?.desktop?.trim() || "";
    const mobileOverride = o?.mobile?.trim() || "";
    return {
      desktopSrc: desktopOverride || def.desktop.src,
      mobileSrc: mobileOverride || def.mobile.src,
      desktopWidth: desktopOverride ? HOME_HERO_DESKTOP_SIZE.width : def.desktop.width,
      desktopHeight: desktopOverride ? HOME_HERO_DESKTOP_SIZE.height : def.desktop.height,
      mobileWidth: mobileOverride ? HOME_HERO_MOBILE_SIZE.width : def.mobile.width,
      mobileHeight: mobileOverride ? HOME_HERO_MOBILE_SIZE.height : def.mobile.height,
      alt: o?.alt?.trim() || def.alt,
      href: o?.href?.trim() || def.href,
    };
  });
}

/** Precarga LCP del primer slide (desktop + móvil con media). */
export function StoreHomeHeroPreload({
  overrides,
}: {
  overrides?: HomeHeroBannerSlide[] | null;
} = {}) {
  const first = resolveHeroSlides(overrides)[0]!;
  return (
    <>
      <link
        rel="preload"
        as="image"
        href={first.desktopSrc}
        type="image/webp"
        media="(min-width: 769px)"
        {...{ fetchPriority: "high" }}
      />
      <link
        rel="preload"
        as="image"
        href={first.mobileSrc}
        type="image/webp"
        media="(max-width: 768px)"
        {...{ fetchPriority: "high" }}
      />
    </>
  );
}

export function StoreHomeHero({
  overrides,
}: {
  overrides?: HomeHeroBannerSlide[] | null;
} = {}) {
  const slides = useMemo(() => resolveHeroSlides(overrides), [overrides]);
  const [heroBannerIndex, setHeroBannerIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroBannerIndex((prev) => (prev + 1) % slides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const heroMountIndexes = useMemo(() => {
    const next = (heroBannerIndex + 1) % slides.length;
    return next === heroBannerIndex ? [heroBannerIndex] : [heroBannerIndex, next];
  }, [heroBannerIndex, slides.length]);

  useEffect(() => {
    const next = slides[(heroBannerIndex + 1) % slides.length]!;
    const warm = (src: string) => {
      const img = new window.Image();
      img.decoding = "async";
      img.src = src;
    };
    warm(next.desktopSrc);
    warm(next.mobileSrc);
  }, [heroBannerIndex, slides]);

  return (
    <section className="hero-section" aria-label="Destacados Four Sensations">
      <div className="banner-placeholder-wrapper" id="hero-banner">
        {heroMountIndexes.map((index) => {
          const slide = slides[index]!;
          const isActive = heroBannerIndex === index;
          const isLcp = index === 0 && heroBannerIndex === 0;
          return (
            <div
              key={`${slide.desktopSrc}-${index}`}
              className={`hero-banner-layer${isActive ? " active" : ""}`}
            >
              <picture>
                <source
                  media="(max-width: 768px)"
                  srcSet={`${slide.mobileSrc} ${slide.mobileWidth}w`}
                  sizes="100vw"
                  type="image/webp"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slide.desktopSrc}
                  srcSet={`${slide.desktopSrc} ${slide.desktopWidth}w`}
                  alt=""
                  className="hero-banner-kenburns"
                  width={slide.desktopWidth}
                  height={slide.desktopHeight}
                  decoding="async"
                  loading={isLcp ? "eager" : "lazy"}
                  fetchPriority={isLcp ? "high" : "low"}
                  sizes="100vw"
                />
              </picture>
              {isActive ? (
                <Link href={slide.href} className="hero-banner-hit" prefetch aria-label={slide.alt} />
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
