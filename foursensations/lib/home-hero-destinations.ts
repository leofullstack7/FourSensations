/** Destinos predefinidos para el hero banner (sección / ancla / subpágina). */
export const HOME_HERO_SECTION_DESTINATIONS = [
  { id: "home", label: "Inicio", href: "/" },
  { id: "featured", label: "Favoritos del Club (ancla)", href: "/#featured" },
  { id: "capilar", label: "Cuidado capilar", href: "/categoria/cuidado-capilar" },
  { id: "corporal", label: "Cuidado corporal", href: "/categoria/cuidado-corporal" },
  { id: "accesorios", label: "Accesorios", href: "/categoria/accesorios" },
  { id: "kits", label: "Kits", href: "/categoria/kits" },
  { id: "mayorista", label: "Mayorista", href: "/mayorista" },
  { id: "sobre", label: "Sobre nosotros", href: "/sobre-nosotros" },
  { id: "cuenta", label: "Mi cuenta · pedidos", href: "/cuenta/pedidos" },
] as const;

export type HomeHeroDestKind = "section" | "product" | "";

export function productHrefFromSlug(slug: string): string {
  const s = slug.trim().replace(/^\/+/, "");
  if (!s) return "/";
  return `/producto/${encodeURIComponent(s)}`;
}
