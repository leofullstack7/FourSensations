import {
  CATEGORY_SHOWCASE_ITEMS,
  type CategoryShowcaseItem,
} from "@/lib/category-showcase";

/** Claves de widgets horizontales / diagonales del home (img2). */
export const HOME_PROMO_WIDGET_KEYS = [
  "capilar",
  "corporal",
  "accesorios",
  "catalogo",
  "instagram",
  "marca",
] as const;

export type HomePromoWidgetKey = (typeof HOME_PROMO_WIDGET_KEYS)[number];

export type HomePromoWidgets = Partial<Record<HomePromoWidgetKey, string>>;

export type HomeShowcaseImageMap = Record<string, string>;

/** Un slide del carrusel hero (escritorio + móvil). */
export type HomeHeroBannerSlide = {
  desktop: string;
  mobile: string;
  alt?: string;
  href?: string;
  /** Cómo se eligió el destino en admin. */
  destKind?: "section" | "product" | "";
  /** Id de sección predefinida o slug de producto (solo UI/admin). */
  destId?: string;
  destLabel?: string;
};

export type HomeContentSettings = {
  showcaseImages: HomeShowcaseImageMap;
  promoWidgets: HomePromoWidgets;
  /** Hasta 4 slides del banner principal del home. Vacío = imagen por defecto del código. */
  heroBanners: HomeHeroBannerSlide[];
};

export const HOME_HERO_SLIDE_COUNT = 4;

export const HOME_HERO_DESKTOP_SIZE = { width: 2560, height: 865 } as const;
export const HOME_HERO_MOBILE_SIZE = { width: 1440, height: 1800 } as const;

export const HOME_CONTENT_IMAGE_SPECS = [
  {
    id: "hero-desktop",
    title: "Hero banner · Escritorio",
    size: "2560 × 865 px",
    ratio: "horizontal ~3:1",
    hint: "Banner principal del home en PC. Usa el espacio completo del carrusel; evita texto crítico en los bordes.",
  },
  {
    id: "hero-mobile",
    title: "Hero banner · Móvil",
    size: "1440 × 1800 px",
    ratio: "vertical 4:5",
    hint: "Misma diapositiva en celular. Centra el sujeto: en móvil se recorta distinto al escritorio.",
  },
  {
    id: "showcase",
    title: "Subcategorías Home",
    size: "840 × 1040 px",
    ratio: "vertical 4:5",
    hint: "Foto vertical del producto o textura. Se ve en las cards redondas bajo el hero.",
  },
  {
    id: "promo",
    title: "Widgets de categoría (capilar / corporal / accesorios)",
    size: "1600 × 900 px",
    ratio: "horizontal 16:9",
    hint: "Imagen ancha de fondo. Evita texto en los bordes: encima va el título del widget.",
  },
  {
    id: "diagonal",
    title: "Widgets Catálogo / Instagram / Marca",
    size: "900 × 1200 px",
    ratio: "vertical 3:4",
    hint: "Paneles estrechos del trío diagonal. Centra el sujeto en el medio de la foto.",
  },
  {
    id: "collage",
    title: "Collage de landings de categoría",
    size: "1200 × 1500 px",
    ratio: "vertical 4:5",
    hint: "Tres fotos por categoría (capilar, corporal, accesorios) en el hero de cada landing.",
  },
] as const;

export const HOME_PROMO_WIDGET_LABELS: Record<HomePromoWidgetKey, string> = {
  capilar: "Cuidado capilar",
  corporal: "Cuidado corporal",
  accesorios: "Accesorios capilares",
  catalogo: "Catálogo (trío)",
  instagram: "Instagram (trío)",
  marca: "Marca / Sobre nosotros (trío)",
};

export function normalizeHomeShowcaseImages(raw: unknown): HomeShowcaseImageMap {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: HomeShowcaseImageMap = {};
  for (const item of CATEGORY_SHOWCASE_ITEMS) {
    const v = source[item.label];
    if (typeof v === "string" && v.trim()) out[item.label] = v.trim();
  }
  return out;
}

export function normalizeHomePromoWidgets(raw: unknown): HomePromoWidgets {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: HomePromoWidgets = {};
  for (const key of HOME_PROMO_WIDGET_KEYS) {
    const v = source[key];
    if (typeof v === "string" && v.trim()) out[key] = v.trim();
  }
  return out;
}

export function normalizeHomeHeroBanners(raw: unknown): HomeHeroBannerSlide[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: HomeHeroBannerSlide[] = [];
  for (let i = 0; i < HOME_HERO_SLIDE_COUNT; i++) {
    const item = arr[i];
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const o = item as Record<string, unknown>;
      const desktop = typeof o.desktop === "string" ? o.desktop.trim() : "";
      const mobile = typeof o.mobile === "string" ? o.mobile.trim() : "";
      const alt = typeof o.alt === "string" ? o.alt.trim() : "";
      const href = typeof o.href === "string" ? o.href.trim() : "";
      const destKindRaw = typeof o.destKind === "string" ? o.destKind.trim() : "";
      const destKind =
        destKindRaw === "section" || destKindRaw === "product" ? destKindRaw : "";
      const destId = typeof o.destId === "string" ? o.destId.trim() : "";
      const destLabel = typeof o.destLabel === "string" ? o.destLabel.trim() : "";
      out.push({
        desktop,
        mobile,
        ...(alt ? { alt } : {}),
        ...(href ? { href } : {}),
        ...(destKind ? { destKind } : {}),
        ...(destId ? { destId } : {}),
        ...(destLabel ? { destLabel } : {}),
      });
    } else {
      out.push({ desktop: "", mobile: "" });
    }
  }
  return out;
}

export function normalizeHomeContent(raw: unknown): HomeContentSettings {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    showcaseImages: normalizeHomeShowcaseImages(source.showcaseImages ?? source),
    promoWidgets: normalizeHomePromoWidgets(source.promoWidgets ?? source),
    heroBanners: normalizeHomeHeroBanners(source.heroBanners),
  };
}

export function resolveShowcaseItems(overrides?: HomeShowcaseImageMap | null): CategoryShowcaseItem[] {
  return CATEGORY_SHOWCASE_ITEMS.map((item) => ({
    ...item,
    image: overrides?.[item.label]?.trim() || item.image,
  }));
}
