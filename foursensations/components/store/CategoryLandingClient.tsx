"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useReveal } from "@/hooks/useReveal";
import { useStoreNavigation } from "@/components/store/StoreNavigationProvider";
import { useStorefrontUi } from "@/components/store/storefront-ui-context";
import { StoreProductCard } from "@/components/store/store-product-card";
import { ProductCollage } from "@/components/store/ProductCollage";
import { StoreFooter } from "@/components/store/StoreFooter";
import type { StoreProduct } from "@/lib/types/product";
import { getCategoryLandingCopy, HAIR_FILTER_GROUPS } from "@/lib/category-landing-theme";
import {
  enrichStorefrontDisplayProducts,
  resolveStorefrontDisplayAfterFilter,
} from "@/lib/store/variant-groups";
import { productMatchesHairSubcategory } from "@/lib/hair-subcategories";
import { effectiveSubcategoryForCategory } from "@/lib/store/category-membership";

export type SubcategoryRow = {
  name: string;
  menuTag: string | null;
};

type CategoryLandingClientProps = {
  categoryLabel: string;
  categorySlug: string;
  categoryIcon: string;
  subcategoriesFromDb: SubcategoryRow[];
  grupoLabels: string[];
  defaultGrupo: string;
  defaultProductTag: string;
  defaultLine?: string;
  collageUrls?: string[];
};

const CATEGORY_PAGE_SIZE = 24;
const TOTAL_SKU_THRESHOLD = 10;
const INITIAL_VISIBLE = 8;
const REVEAL_STEP = 8;
const MIN_NEW_CARDS_PER_CLICK = 8;
const MAX_FETCH_ROUNDS = 25;

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizeGroup(menuTag: string | null): string {
  return menuTag?.trim() ? menuTag.trim() : "General";
}

function subcategoryMatches(productSub: string, filterSub: string): boolean {
  return fold(productSub) === fold(filterSub);
}

function productMatchesHairGroup(
  p: StoreProduct,
  group: string,
  allowedLines: string[],
  categorySlug: string,
): boolean {
  if (productMatchesHairSubcategory(p, group)) return true;
  const effective = effectiveSubcategoryForCategory(p, categorySlug);
  return allowedLines.some(
    (name) =>
      subcategoryMatches(p.subcategory, name) ||
      subcategoryMatches(p.subcategory2 ?? "", name) ||
      subcategoryMatches(effective, name) ||
      fold(p.name) === fold(name),
  );
}

function productMatchesLine(p: StoreProduct, line: string, categorySlug: string): boolean {
  if (!line) return true;
  const target = fold(line);
  const effective = fold(effectiveSubcategoryForCategory(p, categorySlug));
  return (
    fold(p.subcategory) === target ||
    fold(p.subcategory2 ?? "") === target ||
    effective === target ||
    fold(p.name) === target ||
    fold(p.name).includes(target)
  );
}

type FilterOpts = {
  selectedGrupo: string;
  selectedLine: string;
  subcategoriesFromDb: SubcategoryRow[];
  categorySlug: string;
};

function productMatchesCategoryFilters(p: StoreProduct, opts: FilterOpts): boolean {
  const { selectedGrupo, selectedLine, subcategoriesFromDb, categorySlug } = opts;
  if (selectedGrupo) {
    const allowed = subcategoriesFromDb
      .filter((s) => normalizeGroup(s.menuTag) === selectedGrupo)
      .map((s) => s.name);
    if (!productMatchesHairGroup(p, selectedGrupo, allowed, categorySlug)) return false;
  }
  if (selectedLine && !productMatchesLine(p, selectedLine, categorySlug)) return false;
  return true;
}

function computeDisplayCount(allProducts: StoreProduct[], filterOpts: FilterOpts): number {
  const filtered = allProducts.filter((p) => productMatchesCategoryFilters(p, filterOpts));
  return enrichStorefrontDisplayProducts(
    resolveStorefrontDisplayAfterFilter(filtered, allProducts),
    allProducts,
  ).length;
}

function CategoryProductSkeleton() {
  return (
    <div className="cat-mosaic" aria-hidden>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="gb-skel-card cat-mosaic__cell" style={{ minHeight: 280 }}>
          <div className="gb-skel gb-skel-card-img" />
          <div className="gb-skel gb-skel-line gb-skel-line--med" style={{ marginTop: 12 }} />
          <div className="gb-skel gb-skel-line gb-skel-line--short" style={{ marginTop: 8 }} />
        </div>
      ))}
    </div>
  );
}

export function CategoryLandingClient({
  categoryLabel,
  categorySlug,
  categoryIcon: _categoryIcon,
  subcategoriesFromDb,
  grupoLabels,
  defaultGrupo,
  defaultProductTag,
  defaultLine = "",
  collageUrls = [],
}: CategoryLandingClientProps) {
  const { openProductModal, addToCart, toggleFavorite, favorites, mergeCatalogProducts } = useStorefrontUi();
  useStoreNavigation();
  const router = useRouter();
  const pathname = usePathname();

  const hairMode = categorySlug === "cuidado-capilar";
  const accessoryMode = categorySlug === "accesorios";
  const kitsMode = categorySlug === "kits";

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [totalProductCount, setTotalProductCount] = useState(0);
  const [restSkip, setRestSkip] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE);
  const [pulseActive, setPulseActive] = useState(false);
  const loadingRef = useRef(false);

  const copy = useMemo(() => getCategoryLandingCopy(categoryLabel, categorySlug), [categoryLabel, categorySlug]);
  const [selectedGrupo, setSelectedGrupo] = useState(defaultGrupo);
  const [selectedLine, setSelectedLine] = useState(defaultLine || defaultProductTag);

  const filterOpts = useMemo(
    () => ({ selectedGrupo, selectedLine, subcategoriesFromDb, categorySlug }),
    [selectedGrupo, selectedLine, subcategoriesFromDb, categorySlug],
  );

  const syncUrl = useCallback(
    (grupo: string, line: string) => {
      const params = new URLSearchParams();
      if (grupo) params.set("grupo", grupo);
      if (line) params.set("linea", line);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const fetchRawPage = useCallback(
    async (skip: number) => {
      const url = `/api/store/category/${encodeURIComponent(categorySlug)}/products?skip=${skip}&take=${CATEGORY_PAGE_SIZE}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("No se pudo cargar productos");
      const data = (await res.json()) as {
        products?: StoreProduct[];
        hasMore?: boolean;
        totalCount?: number;
      };
      return {
        batch: Array.isArray(data.products) ? data.products : [],
        hasMore: Boolean(data.hasMore),
        totalCount: typeof data.totalCount === "number" ? data.totalCount : null,
      };
    },
    [categorySlug],
  );

  const mergeLocal = useCallback((prev: StoreProduct[], batch: StoreProduct[]) => {
    const map = new Map(prev.map((p) => [p.id, p]));
    for (const p of batch) map.set(p.id, p);
    return Array.from(map.values());
  }, []);

  const fillUntilDisplayCards = useCallback(
    async (opts: {
      startProducts: StoreProduct[];
      startSkip: number;
      startHasMore: boolean;
      minDisplay: number;
      minNewCards: number;
      displayBefore: number;
    }) => {
      let localProducts = opts.startProducts;
      let skip = opts.startSkip;
      let more = opts.startHasMore;
      let total: number | null = null;
      let rounds = 0;

      while (more && rounds < MAX_FETCH_ROUNDS) {
        const displayNow = computeDisplayCount(localProducts, filterOpts);
        const gained = displayNow - opts.displayBefore;
        if (displayNow >= opts.minDisplay && gained >= opts.minNewCards) break;

        const page = await fetchRawPage(skip);
        if (page.totalCount != null) total = page.totalCount;
        if (page.batch.length === 0) {
          more = false;
          break;
        }
        localProducts = mergeLocal(localProducts, page.batch);
        mergeCatalogProducts(page.batch);
        skip += page.batch.length;
        more = page.hasMore;
        rounds += 1;
      }

      return { products: localProducts, skip, hasMore: more, total };
    },
    [fetchRawPage, filterOpts, mergeCatalogProducts, mergeLocal],
  );

  useEffect(() => {
    let cancelled = false;
    setProducts([]);
    setRestSkip(0);
    setHasMore(true);
    setTotalProductCount(0);
    setVisibleLimit(INITIAL_VISIBLE);
    setCatalogLoading(true);
    loadingRef.current = true;

    void (async () => {
      try {
        const first = await fetchRawPage(0);
        if (cancelled) return;
        if (first.totalCount != null) setTotalProductCount(first.totalCount);
        let local = mergeLocal([], first.batch);
        mergeCatalogProducts(first.batch);
        let skip = first.batch.length;
        let more = first.hasMore;
        if (more) {
          const filled = await fillUntilDisplayCards({
            startProducts: local,
            startSkip: skip,
            startHasMore: more,
            minDisplay: 9999,
            minNewCards: 0,
            displayBefore: 0,
          });
          if (cancelled) return;
          local = filled.products;
          skip = filled.skip;
          more = filled.hasMore;
          if (filled.total != null) setTotalProductCount(filled.total);
        }
        if (cancelled) return;
        setProducts(local);
        setRestSkip(skip);
        setHasMore(more);
      } catch {
        if (!cancelled) setHasMore(false);
      } finally {
        loadingRef.current = false;
        if (!cancelled) setCatalogLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cambiar categoría
  }, [categorySlug]);

  const loadMoreCategory = useCallback(() => {
    if (!hasMore || catalogLoading || loadingRef.current) return Promise.resolve();
    setCatalogLoading(true);
    loadingRef.current = true;
    const displayBefore = computeDisplayCount(products, filterOpts);
    return (async () => {
      try {
        const filled = await fillUntilDisplayCards({
          startProducts: products,
          startSkip: restSkip,
          startHasMore: hasMore,
          minDisplay: displayBefore + 1,
          minNewCards: MIN_NEW_CARDS_PER_CLICK,
          displayBefore,
        });
        setProducts(filled.products);
        setRestSkip(filled.skip);
        setHasMore(filled.hasMore);
        if (filled.total != null) setTotalProductCount(filled.total);
      } catch {
        setHasMore(false);
      } finally {
        loadingRef.current = false;
        setCatalogLoading(false);
      }
    })();
  }, [hasMore, catalogLoading, products, filterOpts, restSkip, fillUntilDisplayCards]);

  // Entrar a la categoría siempre muestra el catálogo completo (orden de vitrina).
  // Los filtros del menú no reordenan ni crean un bloque "Selección" arriba.
  useEffect(() => {
    setSelectedGrupo("");
    setSelectedLine("");
    setVisibleLimit(INITIAL_VISIBLE);
    syncUrl("", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cambiar de categoría
  }, [categorySlug]);

  useEffect(() => {
    setVisibleLimit(INITIAL_VISIBLE);
  }, [selectedGrupo, selectedLine]);

  const hasActiveFilters = Boolean(selectedGrupo || selectedLine);

  useEffect(() => {
    setPulseActive(false);
  }, [categorySlug]);

  const displayProducts = useMemo(() => {
    const base = hasActiveFilters
      ? products.filter((p) => productMatchesCategoryFilters(p, filterOpts))
      : products;
    return enrichStorefrontDisplayProducts(
      resolveStorefrontDisplayAfterFilter(base, products),
      products,
    );
  }, [hasActiveFilters, products, filterOpts]);

  const matchedProducts = displayProducts;
  const restProducts: StoreProduct[] = [];

  const shouldCapVisible = false;
  const shownProducts = shouldCapVisible ? displayProducts.slice(0, visibleLimit) : displayProducts;
  const hasHiddenLoaded = shownProducts.length < displayProducts.length;
  const showMoreButton = hasHiddenLoaded || (hasMore && shouldCapVisible);
  const filtered = matchedProducts;

  const onVerMas = () => {
    if (hasHiddenLoaded) {
      setVisibleLimit((n) => n + REVEAL_STEP);
      return;
    }
    void loadMoreCategory().then(() => setVisibleLimit((n) => n + REVEAL_STEP));
  };

  useEffect(() => {
    if (!hasActiveFilters) return;
    if (filtered.length > 0) return;
    if (!hasMore || catalogLoading || loadingRef.current) return;
    void loadMoreCategory();
  }, [hasActiveFilters, filtered.length, hasMore, catalogLoading, loadMoreCategory]);

  useEffect(() => {
    if (catalogLoading || loadingRef.current) return;
    if (!hasMore) return;
    if (totalProductCount <= TOTAL_SKU_THRESHOLD) return;
    if (displayProducts.length >= INITIAL_VISIBLE) return;
    void loadMoreCategory();
  }, [catalogLoading, hasMore, totalProductCount, displayProducts.length, loadMoreCategory]);

  const visibleGroups = useMemo(() => {
    if (!hairMode) return [];
    const fromDb = HAIR_FILTER_GROUPS.filter((g) =>
      grupoLabels.some((x) => fold(x) === fold(g)) ||
      subcategoriesFromDb.some((s) => fold(normalizeGroup(s.menuTag)) === fold(g)),
    );
    return fromDb.length > 0 ? fromDb : grupoLabels;
  }, [hairMode, grupoLabels, subcategoriesFromDb]);

  const lineChips = useMemo(() => {
    if (accessoryMode) {
      return ["Cepillos", "Gorros", "Toallas", "Batas de baño", "Scrunchies", "Ondas", "Cosmetiqueras"];
    }
    if (!hairMode || !selectedGrupo) return [];
    return subcategoriesFromDb
      .filter((s) => fold(normalizeGroup(s.menuTag)) === fold(selectedGrupo))
      .map((s) => s.name);
  }, [accessoryMode, hairMode, selectedGrupo, subcategoriesFromDb]);

  const pickGrupo = (g: string) => {
    setSelectedGrupo(g);
    setSelectedLine("");
    syncUrl(g, "");
  };

  const pickLine = (line: string) => {
    setSelectedLine(line);
    syncUrl(selectedGrupo, line);
  };

  const groupedShown = useMemo(
    () => [{ title: null as string | null, items: shownProducts, pulse: pulseActive }],
    [shownProducts, pulseActive],
  );

  useReveal();

  const showInitialSkeleton = catalogLoading && products.length === 0;

  return (
    <main className="category-landing-page">
      <section
        className="fs-account-hero fs-cat-hero"
        data-landing-slug={categorySlug}
        aria-label={`Categoría ${categoryLabel}`}
      >
        <div className="fs-account-hero__copy">
          <p className="fs-account-hero__eyebrow">{copy.eyebrow}</p>
          <h1>{copy.headline}</h1>
          <p style={{ whiteSpace: "pre-line" }}>{copy.subtitle}</p>
          {copy.commercialLine ? <p className="fs-cat-commercial">{copy.commercialLine}</p> : null}
          <div className="category-landing-cta-row" style={{ marginTop: 18 }}>
            <Link href="/" className="btn btn-outline btn-sm">
              {copy.ctaBack}
            </Link>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                pickGrupo("");
                document.getElementById("cat-catalog")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {copy.ctaExplore}
            </button>
          </div>
        </div>
        <ProductCollage sources={collageUrls} />
      </section>

      {copy.benefits.length > 0 ? (
        <section className="fs-cat-benefits">
          <div className="container fs-cat-benefits__grid">
            {copy.benefits.map((b) => (
              <article key={b.title} className="fs-cat-benefit">
                <span aria-hidden>{b.icon}</span>
                <h3>{b.title}</h3>
                <p>{b.text}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <section className="section-pad reveal" id="cat-catalog" style={{ paddingTop: 8 }}>
        <div className="container">
          {hairMode || accessoryMode || categorySlug === "cuidado-corporal" ? null : (
          <div className="category-filter-panel">
            <div className="category-filter-title">Filtrar el catálogo</div>
            <p className="fs-cat-filter-lead">Encuentra lo que buscas dentro de {categoryLabel}.</p>

            {lineChips.length > 0 ? (
              <div className="category-filter-step" style={{ marginTop: 16 }}>
                <div className="category-filter-label">Línea</div>
                <div className="category-chip-row">
                  <button
                    type="button"
                    className={`category-filter-chip${selectedLine === "" ? " active" : ""}`}
                    onClick={() => pickLine("")}
                  >
                    Todas
                  </button>
                  {lineChips.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className={`category-filter-chip${fold(selectedLine) === fold(name) ? " active" : ""}`}
                      onClick={() => pickLine(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          )}

          <p className="fs-cat-count">
            {showInitialSkeleton
              ? "Cargando productos…"
              : hasActiveFilters
                ? `${shownProducts.length} productos · filtro activo en ${categoryLabel}`
                : `Mostrando ${shownProducts.length} de ${totalProductCount} en ${categoryLabel}`}
            {catalogLoading && products.length > 0 ? " · cargando más…" : ""}
          </p>

          {showInitialSkeleton ? (
            <CategoryProductSkeleton />
          ) : shownProducts.length === 0 ? (
            <div className="admin-card" style={{ padding: 22, textAlign: "center", color: "var(--text-muted)" }}>
              {catalogLoading || (hasActiveFilters && hasMore) ? (
                <>Buscando productos…</>
              ) : (
                <>Aún no hay productos publicados en esta categoría.</>
              )}
            </div>
          ) : (
            <>
              {groupedShown.map((group) => (
                <div key={group.title ?? "all"} className="fs-cat-group">
                  {group.title ? <h2 className="fs-cat-group__title">{group.title}</h2> : null}
                  <div
                    className={`cat-mosaic${accessoryMode ? " cat-mosaic--accessories" : ""}${
                      kitsMode ? " cat-mosaic--kits" : ""
                    }`}
                  >
                    {group.items.map((p, i) => (
                      <div
                        key={`${categorySlug}-${p.id}`}
                        className={`cat-mosaic__cell${group.pulse ? " cat-mosaic__cell--pulse" : ""}${
                          kitsMode ? " cat-mosaic__cell--kit" : ""
                        }`}
                        style={kitsMode ? { animationDelay: `${(i % 6) * 0.35}s` } : undefined}
                      >
                        <StoreProductCard
                          product={p}
                          isFav={favorites.includes(p.id)}
                          onOpen={openProductModal}
                          onToggleFav={toggleFavorite}
                          onAddCart={addToCart}
                          imagePriority={i < 4}
                          compact
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {showMoreButton ? (
                <div style={{ display: "flex", justifyContent: "center", margin: "28px 0 8px" }}>
                  <button type="button" className="btn btn-outline" onClick={onVerMas} disabled={catalogLoading}>
                    {catalogLoading ? "Cargando productos…" : "Ver más productos"}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>
      <StoreFooter />
    </main>
  );
}
