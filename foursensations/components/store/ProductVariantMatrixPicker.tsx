"use client";

import { useEffect, useMemo, useState } from "react";
import type { StoreProduct } from "@/lib/types/product";
import { normalizeColorHex } from "@/lib/product-color";
import { normalizeSizeCode, type ProductSizeCode } from "@/lib/product-size";
import {
  analyzeVariantMatrix,
  colorsAvailableForSize,
  findVariantByColorAndSize,
  matrixSelectionComplete,
  sizesAvailableForColor,
} from "@/lib/store/variant-matrix";
import { ProductColorSwatchField } from "@/components/store/ProductColorSwatchField";
import { formatProductVariantLabel } from "@/lib/store/variant-cart";

type Props = {
  variants: StoreProduct[];
  selectedId?: string | null;
  /** Si true, pulsa visualmente hasta elegir. */
  pulse?: boolean;
  size?: "sm" | "md";
  onSelect: (product: StoreProduct) => void;
  /** Se llama cuando la selección color×tamaño queda incompleta. */
  onIncomplete?: () => void;
};

/**
 * Selector color / tamaño con cascada:
 * - Al elegir color, solo se listan tamaños de ese color.
 * - Al elegir tamaño, solo se listan colores de ese tamaño.
 * Si el grupo no es matriz, cae a swatches o botones simples.
 */
export function ProductVariantMatrixPicker({
  variants,
  selectedId = null,
  pulse = false,
  size = "md",
  onSelect,
}: Props) {
  const axes = useMemo(() => analyzeVariantMatrix(variants), [variants]);
  const selected = useMemo(
    () => variants.find((v) => v.id === selectedId) ?? null,
    [variants, selectedId],
  );

  const [colorHex, setColorHex] = useState<string | null>(
    () => normalizeColorHex(selected?.colorHex) ?? null,
  );
  const [sizeCode, setSizeCode] = useState<ProductSizeCode | null>(
    () => normalizeSizeCode(selected?.sizeCode),
  );

  useEffect(() => {
    setColorHex(normalizeColorHex(selected?.colorHex) ?? null);
    setSizeCode(normalizeSizeCode(selected?.sizeCode));
  }, [selected?.id, selected?.colorHex, selected?.sizeCode]);

  const availableColors = useMemo(
    () => colorsAvailableForSize(variants, sizeCode),
    [variants, sizeCode],
  );
  const availableSizes = useMemo(
    () => sizesAvailableForColor(variants, colorHex),
    [variants, colorHex],
  );

  const colorSwatchItems = useMemo(() => {
    return availableColors.map((c) => {
      const match =
        findVariantByColorAndSize(variants, c.hex, sizeCode) ??
        variants.find((v) => normalizeColorHex(v.colorHex) === c.hex);
      return {
        id: match?.id ?? c.hex,
        colorHex: c.hex,
        colorName: c.name,
        name: c.name || c.hex,
      };
    });
  }, [availableColors, variants, sizeCode]);

  const resolveAndSelect = (nextColor: string | null, nextSize: ProductSizeCode | null) => {
    const hit = findVariantByColorAndSize(variants, nextColor, nextSize);
    if (hit) onSelect(hit);
  };

  const pickColor = (hexOrId: string) => {
    const fromSwatch = availableColors.find((c) => c.hex === hexOrId);
    const fromVariant = variants.find((v) => v.id === hexOrId);
    const hex =
      fromSwatch?.hex ??
      normalizeColorHex(fromVariant?.colorHex) ??
      normalizeColorHex(hexOrId);
    if (!hex) return;

    let nextSize = sizeCode;
    const sizesFor = sizesAvailableForColor(variants, hex);
    if (nextSize && !sizesFor.includes(nextSize)) {
      nextSize = sizesFor[0] ?? null;
    } else if (!nextSize && axes.isMatrix && sizesFor.length === 1) {
      nextSize = sizesFor[0]!;
    }

    setColorHex(hex);
    setSizeCode(nextSize);
    resolveAndSelect(hex, nextSize);
  };

  const pickSize = (code: ProductSizeCode) => {
    let nextColor = colorHex;
    const colorsFor = colorsAvailableForSize(variants, code);
    if (nextColor && !colorsFor.some((c) => c.hex === nextColor)) {
      nextColor = colorsFor[0]?.hex ?? null;
    } else if (!nextColor && axes.isMatrix && colorsFor.length === 1) {
      nextColor = colorsFor[0]!.hex;
    }

    setSizeCode(code);
    setColorHex(nextColor);
    resolveAndSelect(nextColor, code);
  };

  if (variants.length < 2 && !axes.hasColors && !axes.hasSizes) return null;

  const chosen = matrixSelectionComplete(variants, colorHex, sizeCode);
  const pulseClass = pulse && !chosen ? " product-modal-color-picker--pulse" : "";

  // Solo colores (sin tamaños)
  if (axes.hasColors && !axes.hasSizes) {
    return (
      <div className={`product-variant-matrix${pulseClass}`}>
        <div className="product-variant-matrix__label">Colores disponibles</div>
        {!chosen ? (
          <p className="product-modal-color-picker__hint">Selecciona el color que deseas</p>
        ) : null}
        <ProductColorSwatchField
          items={variants}
          selectedId={selectedId}
          onSelect={(id) => {
            const next = variants.find((v) => v.id === id);
            if (next) {
              setColorHex(normalizeColorHex(next.colorHex));
              onSelect(next);
            }
          }}
          size={size}
        />
      </div>
    );
  }

  // Solo tamaños (sin colores)
  if (axes.hasSizes && !axes.hasColors) {
    return (
      <div className={`product-variant-matrix${pulseClass}`}>
        <div className="product-variant-matrix__label">Tamaños disponibles</div>
        {!chosen ? (
          <p className="product-modal-color-picker__hint">Selecciona el tamaño que deseas</p>
        ) : null}
        <div className="product-variant-matrix__sizes">
          {axes.sizes.map((s) => {
            const hit = findVariantByColorAndSize(variants, null, s);
            const active = selectedId === hit?.id || sizeCode === s;
            return (
              <button
                key={s}
                type="button"
                className={`btn btn-sm ${active && chosen ? "btn-primary" : "btn-outline"}`}
                disabled={!hit}
                onClick={() => {
                  if (!hit) return;
                  setSizeCode(s);
                  onSelect(hit);
                }}
              >
                {s}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Matriz color × tamaño
  if (axes.isMatrix) {
    return (
      <div className={`product-variant-matrix${pulseClass}`}>
        <div className="product-variant-matrix__label">Color</div>
        {!colorHex ? (
          <p className="product-modal-color-picker__hint">Elige un color</p>
        ) : null}
        <ProductColorSwatchField
          items={colorSwatchItems}
          selectedId={
            colorHex
              ? colorSwatchItems.find((i) => normalizeColorHex(i.colorHex) === colorHex)?.id ?? null
              : null
          }
          onSelect={pickColor}
          size={size}
        />

        <div className="product-variant-matrix__label" style={{ marginTop: 14 }}>
          Tamaño
        </div>
        {!sizeCode ? (
          <p className="product-modal-color-picker__hint">
            {colorHex ? "Elige un tamaño disponible para este color" : "Elige un tamaño"}
          </p>
        ) : null}
        <div className="product-variant-matrix__sizes">
          {axes.sizes.map((s) => {
            const enabled = !colorHex || availableSizes.includes(s);
            const active = sizeCode === s;
            return (
              <button
                key={s}
                type="button"
                className={`btn btn-sm ${active && chosen ? "btn-primary" : "btn-outline"}`}
                disabled={!enabled}
                title={enabled ? s : "No disponible en este color"}
                onClick={() => pickSize(s)}
              >
                {s}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Variantes sin color/tamaño tipados
  return (
    <div className={`product-variant-matrix${pulseClass}`}>
      <div className="product-variant-matrix__label">Variantes disponibles</div>
      <div className="product-variant-matrix__sizes">
        {variants.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`btn btn-sm ${selectedId === v.id ? "btn-primary" : "btn-outline"}`}
            onClick={() => onSelect(v)}
          >
            {formatProductVariantLabel(v) || v.name}
          </button>
        ))}
      </div>
    </div>
  );
}
