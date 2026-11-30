"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminImageBankModal } from "@/components/admin/AdminImageBankModal";
import { adminFetch } from "@/lib/api/admin-fetch";
import { uploadAdminImage, type AdminUploadResult } from "@/lib/api/admin-upload";
import { CATEGORY_SHOWCASE_ITEMS } from "@/lib/category-showcase";
import {
  HOME_CONTENT_IMAGE_SPECS,
  HOME_HERO_SLIDE_COUNT,
  HOME_PROMO_WIDGET_KEYS,
  HOME_PROMO_WIDGET_LABELS,
  normalizeHomeContent,
  type HomeContentSettings,
  type HomeHeroBannerSlide,
  type HomePromoWidgetKey,
} from "@/lib/home-content";
import {
  LANDING_COLLAGE_SLUGS,
  normalizeLandingCollages,
  type LandingCollageSlug,
  type LandingCollages,
} from "@/lib/site-settings";
import { getDefaultHeroBannerSlides } from "@/components/store/StoreHomeHero";
import {
  HOME_HERO_SECTION_DESTINATIONS,
  productHrefFromSlug,
} from "@/lib/home-hero-destinations";
import { fetchAdminProducts } from "@/lib/api/admin-products";
import type { AdminProduct } from "@/lib/types/admin";

const COLLAGE_LABELS: Record<LandingCollageSlug, string> = {
  "cuidado-capilar": "Cuidado capilar",
  "cuidado-corporal": "Cuidado corporal",
  kits: "Kits",
  accesorios: "Accesorios",
  mayorista: "Mayorista",
};

const SHOTS = ["fs-account-collage__shot--a", "fs-account-collage__shot--b", "fs-account-collage__shot--c"] as const;

type TabId = "guide" | "hero" | "showcase" | "widgets" | "collages";

type Props = {
  active: boolean;
  showToast: (msg: string, type?: string) => void;
};

function SpecCard({
  title,
  size,
  ratio,
  hint,
}: {
  title: string;
  size: string;
  ratio: string;
  hint: string;
}) {
  return (
    <article
      style={{
        padding: 14,
        borderRadius: 14,
        border: "1px solid rgba(200,168,162,0.35)",
        background: "linear-gradient(180deg, #fff 0%, #faf7f4 100%)",
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.45 }}>
        <strong>Tamaño recomendado:</strong> {size}
        <br />
        <strong>Proporción:</strong> {ratio}
        <br />
        {hint}
        <br />
        Formato: JPG/PNG/WebP (se convierte a WebP al subir).
      </div>
    </article>
  );
}

function formatKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toastForUpload(result: AdminUploadResult): string {
  if (!result.optimized || result.beforeBytes <= result.afterBytes) {
    return "Imagen publicada (WebP)";
  }
  const saved = result.beforeBytes - result.afterBytes;
  const pct = Math.round((saved / result.beforeBytes) * 100);
  return `Publicada en WebP · ${formatKb(result.beforeBytes)} → ${formatKb(result.afterBytes)} (−${pct}%)`;
}

function ImageSlot({
  label,
  url,
  busy,
  onPick,
  onPickUrl,
  aspect = "4 / 5",
}: {
  label: string;
  url: string;
  busy: boolean;
  onPick: (file: File) => void;
  onPickUrl?: (url: string) => void;
  aspect?: string;
}) {
  const [bankOpen, setBankOpen] = useState(false);
  return (
    <div
      style={{
        border: "1px solid rgba(200,168,162,0.3)",
        borderRadius: 14,
        overflow: "hidden",
        background: "var(--ivory, #faf7f4)",
      }}
    >
      <div style={{ aspectRatio: aspect, position: "relative", background: "#eee" }}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--text-muted)", fontSize: 12 }}>
            Sin imagen
          </div>
        )}
      </div>
      <div style={{ padding: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>{label}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label className="btn btn-outline btn-sm" style={{ width: "100%", cursor: busy ? "wait" : "pointer" }}>
            {busy ? "Optimizando a WebP…" : url ? "Subir nueva" : "Subir foto"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp"
              disabled={busy}
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) onPick(file);
              }}
            />
          </label>
          {onPickUrl ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              style={{ width: "100%" }}
              onClick={() => setBankOpen(true)}
            >
              🗂️ Banco de imágenes
            </button>
          ) : null}
        </div>
      </div>
      {bankOpen && onPickUrl ? (
        <AdminImageBankModal
          onClose={() => setBankOpen(false)}
          onPick={(picked) => {
            onPickUrl(picked);
            setBankOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function AdminLandingContentPanel({ active, showToast }: Props) {
  const [tab, setTab] = useState<TabId>("guide");
  const [section, setSection] = useState<LandingCollageSlug>("cuidado-capilar");
  const [collages, setCollages] = useState<LandingCollages | null>(null);
  const [homeContent, setHomeContent] = useState<HomeContentSettings | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [collageBankIndex, setCollageBankIndex] = useState<number | null>(null);
  const [heroDestPicker, setHeroDestPicker] = useState<number | null>(null);
  const [heroDestMode, setHeroDestMode] = useState<"ask" | "section" | "product">("ask");
  const [productSearch, setProductSearch] = useState("");
  const [productOptions, setProductOptions] = useState<AdminProduct[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);

  const load = useCallback(async () => {
    const res = await adminFetch("/api/admin/site-settings", { cache: "no-store", credentials: "include" });
    const data = (await res.json()) as {
      landingCollages?: unknown;
      homeContent?: unknown;
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || "No se pudo leer el contenido");
    setCollages(normalizeLandingCollages(data.landingCollages));
    setHomeContent(normalizeHomeContent(data.homeContent));
  }, []);

  useEffect(() => {
    if (!active) return;
    void load().catch((e) => showToast(e instanceof Error ? e.message : "No se pudo cargar", "danger"));
  }, [active, load, showToast]);

  const saveHomeContent = async (
    next: HomeContentSettings,
    key: string,
    uploadMeta?: AdminUploadResult,
  ) => {
    setBusyKey(key);
    try {
      const res = await adminFetch("/api/admin/site-settings", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeContent: next }),
      });
      const data = (await res.json()) as { homeContent?: unknown; error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo guardar");
      setHomeContent(normalizeHomeContent(data.homeContent));
      showToast(uploadMeta ? toastForUpload(uploadMeta) : "Imagen publicada", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo guardar", "danger");
    } finally {
      setBusyKey(null);
    }
  };

  const uploadShowcase = async (label: string, file: File) => {
    if (!homeContent) return;
    setBusyKey(`showcase:${label}`);
    try {
      const uploaded = await uploadAdminImage(file);
      await saveHomeContent(
        {
          ...homeContent,
          showcaseImages: { ...homeContent.showcaseImages, [label]: uploaded.url },
        },
        `showcase:${label}`,
        uploaded,
      );
    } catch (e) {
      setBusyKey(null);
      showToast(e instanceof Error ? e.message : "No se pudo subir", "danger");
    }
  };

  const uploadPromo = async (key: HomePromoWidgetKey, file: File) => {
    if (!homeContent) return;
    setBusyKey(`promo:${key}`);
    try {
      const uploaded = await uploadAdminImage(file);
      await saveHomeContent(
        {
          ...homeContent,
          promoWidgets: { ...homeContent.promoWidgets, [key]: uploaded.url },
        },
        `promo:${key}`,
        uploaded,
      );
    } catch (e) {
      setBusyKey(null);
      showToast(e instanceof Error ? e.message : "No se pudo subir", "danger");
    }
  };

  const applyCollageUrl = async (index: number, url: string, uploadMeta?: AdminUploadResult) => {
    if (!collages) return;
    setBusyKey(`collage:${section}:${index}`);
    try {
      const next = normalizeLandingCollages({
        ...collages,
        [section]: collages[section].map((current, i) => (i === index ? url : current)),
      });
      const res = await adminFetch("/api/admin/site-settings", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ landingCollages: next }),
      });
      const data = (await res.json()) as { landingCollages?: unknown; error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo guardar");
      setCollages(normalizeLandingCollages(data.landingCollages));
      showToast(uploadMeta ? toastForUpload(uploadMeta) : "Imagen actualizada", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo guardar la foto", "danger");
    } finally {
      setBusyKey(null);
    }
  };

  const saveCollageSlot = async (index: number, file: File) => {
    if (!collages) return;
    setBusyKey(`collage:${section}:${index}`);
    try {
      const uploaded = await uploadAdminImage(file);
      await applyCollageUrl(index, uploaded.url, uploaded);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudo subir la foto", "danger");
      setBusyKey(null);
    }
  };

  const applyShowcaseUrl = async (label: string, url: string, uploadMeta?: AdminUploadResult) => {
    if (!homeContent) return;
    await saveHomeContent(
      {
        ...homeContent,
        showcaseImages: { ...homeContent.showcaseImages, [label]: url },
      },
      `showcase:${label}`,
      uploadMeta,
    );
  };

  const applyPromoUrl = async (key: HomePromoWidgetKey, url: string, uploadMeta?: AdminUploadResult) => {
    if (!homeContent) return;
    await saveHomeContent(
      {
        ...homeContent,
        promoWidgets: { ...homeContent.promoWidgets, [key]: url },
      },
      `promo:${key}`,
      uploadMeta,
    );
  };

  const defaultHeroSlides = getDefaultHeroBannerSlides();

  const heroSlidesForUi = (homeContent?.heroBanners ?? []).map((slide, i) => {
    const fallback = defaultHeroSlides[i]!;
    return {
      desktop: slide.desktop || fallback.desktop,
      mobile: slide.mobile || fallback.mobile,
      alt: slide.alt || fallback.alt || "",
      href: slide.href || fallback.href || "",
      destKind: slide.destKind || "",
      destId: slide.destId || "",
      destLabel: slide.destLabel || "",
      hasDesktopOverride: Boolean(slide.desktop),
      hasMobileOverride: Boolean(slide.mobile),
    };
  });

  const ensureProducts = async () => {
    if (productsLoaded) return;
    try {
      const list = await fetchAdminProducts();
      setProductOptions(list.filter((p) => p.active !== false));
      setProductsLoaded(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "No se pudieron cargar productos", "danger");
    }
  };

  const patchHeroSlide = async (
    index: number,
    patch: Partial<HomeHeroBannerSlide>,
    busy: string,
    uploadMeta?: AdminUploadResult,
  ) => {
    if (!homeContent) return;
    const nextBanners = homeContent.heroBanners.map((slide, i) =>
      i === index ? { ...slide, ...patch } : slide,
    );
    await saveHomeContent({ ...homeContent, heroBanners: nextBanners }, busy, uploadMeta);
  };

  const openHeroDestPicker = (index: number) => {
    setHeroDestPicker(index);
    setHeroDestMode("ask");
    setProductSearch("");
  };

  const applyHeroSection = async (index: number, sectionId: string) => {
    const dest = HOME_HERO_SECTION_DESTINATIONS.find((d) => d.id === sectionId);
    if (!dest) return;
    await patchHeroSlide(
      index,
      {
        href: dest.href,
        destKind: "section",
        destId: dest.id,
        destLabel: dest.label,
      },
      `hero:${index}:dest`,
    );
    setHeroDestPicker(null);
  };

  const applyHeroProduct = async (index: number, product: AdminProduct) => {
    const href = productHrefFromSlug(product.slug);
    await patchHeroSlide(
      index,
      {
        href,
        destKind: "product",
        destId: product.slug,
        destLabel: product.name,
      },
      `hero:${index}:dest`,
    );
    setHeroDestPicker(null);
  };

  const uploadHeroSlot = async (index: number, kind: "desktop" | "mobile", file: File) => {
    if (!homeContent) return;
    const busy = `hero:${index}:${kind}`;
    setBusyKey(busy);
    try {
      const uploaded = await uploadAdminImage(file, {
        maxEdge: kind === "desktop" ? 2560 : 1440,
      });
      await patchHeroSlide(index, { [kind]: uploaded.url }, busy, uploaded);
    } catch (e) {
      setBusyKey(null);
      showToast(e instanceof Error ? e.message : "No se pudo subir", "danger");
    }
  };

  const applyHeroSlotUrl = async (index: number, kind: "desktop" | "mobile", url: string) => {
    await patchHeroSlide(index, { [kind]: url }, `hero:${index}:${kind}`);
  };

  const resetHeroSlide = async (index: number) => {
    if (!homeContent) return;
    await patchHeroSlide(
      index,
      { desktop: "", mobile: "", href: "", destKind: "", destId: "", destLabel: "" },
      `hero:${index}:reset`,
    );
  };

  const tabs: { id: TabId; label: string }[] = [
    { id: "guide", label: "Tamaños recomendados" },
    { id: "hero", label: "Hero banner" },
    { id: "showcase", label: "Subcategorías Home" },
    { id: "widgets", label: "Widgets Home" },
    { id: "collages", label: "Collages de categoría" },
  ];

  const collageSlots = collages?.[section] ?? ["", "", ""];

  return (
    <div className="admin-card" style={{ padding: 22 }}>
      <h2 className="admin-card-title" style={{ marginTop: 0, marginBottom: 8 }}>
        Contenido de la tienda
      </h2>
      <p style={{ marginTop: 0, color: "var(--text-muted)", fontSize: 13, lineHeight: 1.5 }}>
        Cambia las imágenes del home y de las landings. Al subir, el sistema las{" "}
        <strong>optimiza y convierte a WebP</strong> (máx. 1920&nbsp;px) para que la tienda cargue más rápido.
        Usa las medidas recomendadas para que se vean nítidas en móvil y escritorio.
      </p>

      <div className="category-chip-row" style={{ marginBottom: 18 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`category-filter-chip${tab === t.id ? " active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "guide" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
          {HOME_CONTENT_IMAGE_SPECS.map((spec) => (
            <SpecCard key={spec.id} title={spec.title} size={spec.size} ratio={spec.ratio} hint={spec.hint} />
          ))}
        </div>
      ) : null}

      {tab === "hero" ? (
        <>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 0, lineHeight: 1.5 }}>
            Carrusel principal del home ({HOME_HERO_SLIDE_COUNT} diapositivas). Cada slide necesita una imagen de{" "}
            <strong>escritorio (2560 × 865 px)</strong> y una de <strong>móvil (1440 × 1800 px)</strong>. Puedes
            subir desde tu dispositivo o elegirla del banco de imágenes de la tienda. Si no cambias una foto, se
            mantiene la actual.
          </p>
          {!homeContent ? (
            <p>Cargando…</p>
          ) : (
            <div style={{ display: "grid", gap: 18 }}>
              {heroSlidesForUi.map((slide, index) => (
                <div
                  key={`hero-slide-${index}`}
                  style={{
                    border: "1px solid rgba(200,168,162,0.35)",
                    borderRadius: 16,
                    padding: 14,
                    background: "linear-gradient(180deg, #fff 0%, #faf7f4 100%)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      alignItems: "center",
                      marginBottom: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 14 }}>Diapositiva {index + 1}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                        {slide.hasDesktopOverride || slide.hasMobileOverride
                          ? "Personalizada (admin)"
                          : "Imagen por defecto de la tienda"}
                      </div>
                    </div>
                    {(slide.hasDesktopOverride || slide.hasMobileOverride) && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyKey != null}
                        onClick={() => void resetHeroSlide(index)}
                      >
                        {busyKey === `hero:${index}:reset` ? "Restaurando…" : "Restaurar originales"}
                      </button>
                    )}
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                      gap: 12,
                    }}
                  >
                    <ImageSlot
                      label={`Escritorio · 2560 × 865 px`}
                      url={slide.desktop}
                      busy={busyKey === `hero:${index}:desktop`}
                      onPick={(file) => void uploadHeroSlot(index, "desktop", file)}
                      onPickUrl={(url) => void applyHeroSlotUrl(index, "desktop", url)}
                      aspect="2560 / 865"
                    />
                    <ImageSlot
                      label={`Móvil · 1440 × 1800 px`}
                      url={slide.mobile}
                      busy={busyKey === `hero:${index}:mobile`}
                      onPick={(file) => void uploadHeroSlot(index, "mobile", file)}
                      onPickUrl={(url) => void applyHeroSlotUrl(index, "mobile", url)}
                      aspect="4 / 5"
                    />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
                      Destino al hacer clic:{" "}
                      <strong style={{ color: "var(--dark)" }}>
                        {slide.destLabel || slide.href || "Sin destino personalizado"}
                      </strong>
                    </div>
                    {heroDestPicker === index ? (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          border: "1px solid rgba(200,168,162,0.35)",
                          background: "#fff",
                        }}
                      >
                        {heroDestMode === "ask" ? (
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 13, fontWeight: 600, alignSelf: "center" }}>
                              Quiero que me lleve a:
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => setHeroDestMode("section")}
                            >
                              Sección
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                setHeroDestMode("product");
                                void ensureProducts();
                              }}
                            >
                              Producto
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              onClick={() => setHeroDestPicker(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : null}
                        {heroDestMode === "section" ? (
                          <div style={{ display: "grid", gap: 6 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Elige una sección</div>
                            {HOME_HERO_SECTION_DESTINATIONS.map((dest) => (
                              <button
                                key={dest.id}
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ justifyContent: "flex-start" }}
                                disabled={busyKey != null}
                                onClick={() => void applyHeroSection(index, dest.id)}
                              >
                                {dest.label}{" "}
                                <span style={{ color: "var(--text-muted)", marginLeft: 6 }}>{dest.href}</span>
                              </button>
                            ))}
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setHeroDestMode("ask")}>
                              Atrás
                            </button>
                          </div>
                        ) : null}
                        {heroDestMode === "product" ? (
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Buscar producto</div>
                            <input
                              className="form-input"
                              value={productSearch}
                              onChange={(e) => setProductSearch(e.target.value)}
                              placeholder="Escribe el nombre…"
                              style={{ marginBottom: 8 }}
                            />
                            <div style={{ maxHeight: 220, overflow: "auto", display: "grid", gap: 4 }}>
                              {productOptions
                                .filter((p) =>
                                  !productSearch.trim()
                                    ? true
                                    : p.name.toLowerCase().includes(productSearch.trim().toLowerCase()),
                                )
                                .slice(0, 40)
                                .map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    style={{ justifyContent: "flex-start" }}
                                    disabled={busyKey != null}
                                    onClick={() => void applyHeroProduct(index, p)}
                                  >
                                    {p.name}
                                  </button>
                                ))}
                            </div>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ marginTop: 8 }}
                              onClick={() => setHeroDestMode("ask")}
                            >
                              Atrás
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyKey != null}
                        onClick={() => openHeroDestPicker(index)}
                      >
                        Quiero que me lleve a…
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === "showcase" ? (
        <>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 0 }}>
            Cards de <strong>Subcategorías</strong> bajo el hero. Recomendado: <strong>840 × 1040 px</strong> (vertical 4:5).
          </p>
          {!homeContent ? (
            <p>Cargando…</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
              {CATEGORY_SHOWCASE_ITEMS.map((item) => (
                <ImageSlot
                  key={item.label}
                  label={item.displayName}
                  url={homeContent.showcaseImages[item.label] || item.image}
                  busy={busyKey === `showcase:${item.label}`}
                  onPick={(file) => void uploadShowcase(item.label, file)}
                  onPickUrl={(url) => void applyShowcaseUrl(item.label, url)}
                  aspect="4 / 5"
                />
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === "widgets" ? (
        <>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 0 }}>
            Widgets horizontales del home. Categorías: <strong>1600 × 900 px</strong>. Trío Catálogo/IG/Marca:{" "}
            <strong>900 × 1200 px</strong>.
          </p>
          {!homeContent ? (
            <p>Cargando…</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
              {HOME_PROMO_WIDGET_KEYS.map((key) => {
                const isDiagonal = key === "catalogo" || key === "instagram" || key === "marca";
                return (
                  <ImageSlot
                    key={key}
                    label={HOME_PROMO_WIDGET_LABELS[key]}
                    url={homeContent.promoWidgets[key] || ""}
                    busy={busyKey === `promo:${key}`}
                    onPick={(file) => void uploadPromo(key, file)}
                    onPickUrl={(url) => void applyPromoUrl(key, url)}
                    aspect={isDiagonal ? "3 / 4" : "16 / 9"}
                  />
                );
              })}
            </div>
          )}
        </>
      ) : null}

      {tab === "collages" ? (
        <>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 0 }}>
            Collage del hero en cada categoría. Recomendado: <strong>1200 × 1500 px</strong> por foto.
          </p>
          <div className="category-chip-row" style={{ marginBottom: 18 }}>
            {LANDING_COLLAGE_SLUGS.map((slug) => (
              <button
                key={slug}
                type="button"
                className={`category-filter-chip${section === slug ? " active" : ""}`}
                onClick={() => setSection(slug)}
              >
                {COLLAGE_LABELS[slug]}
              </button>
            ))}
          </div>
          <div className="admin-landing-collage">
            <div className="fs-account-collage" aria-hidden={false}>
              <span className="fs-account-collage__orb fs-account-collage__orb--1" />
              <span className="fs-account-collage__orb fs-account-collage__orb--2" />
              <span className="fs-account-collage__bloom" />
              {collageSlots.map((url, index) => (
                <figure key={`${section}-${index}`} className={`fs-account-collage__shot ${SHOTS[index]}`}>
                  {url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={url} alt="" />
                  ) : (
                    <span className="admin-landing-collage__empty">Foto {index + 1}</span>
                  )}
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "center", marginTop: 4 }}>
                    <label className="admin-landing-collage__change">
                      {busyKey === `collage:${section}:${index}` ? "Optimizando…" : "Subir"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp"
                        disabled={busyKey != null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void saveCollageSlot(index, file);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={busyKey != null}
                      onClick={() => setCollageBankIndex(index)}
                    >
                      Banco
                    </button>
                  </div>
                </figure>
              ))}
            </div>
            {section === "accesorios" ? (
              <p style={{ marginTop: 12, fontSize: 12, color: "var(--text-muted)" }}>
                Estas tres fotos alimentan el collage de la landing <strong>Accesorios</strong>. También puedes
                cambiar el widget «Accesorios capilares» en la pestaña Widgets Home.
              </p>
            ) : null}
            {section === "mayorista" ? (
              <p style={{ marginTop: 12, fontSize: 12, color: "var(--text-muted)" }}>
                Estas tres fotos alimentan el collage del hero en <strong>/mayorista</strong>.
              </p>
            ) : null}
          </div>
          {collageBankIndex != null ? (
            <AdminImageBankModal
              onClose={() => setCollageBankIndex(null)}
              onPick={(url) => {
                const idx = collageBankIndex;
                setCollageBankIndex(null);
                void applyCollageUrl(idx, url);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
