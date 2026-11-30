"use client";

import { useState } from "react";
import { PRODUCT_SIZE_CODES, type ProductSizeCode } from "@/lib/product-size";

export type AddVariantKind = "color" | "size";

export type AddVariantDraft = {
  kind: AddVariantKind;
  colorHex: string;
  colorName: string;
  sizeCode: ProductSizeCode | "";
  name: string;
  price: string;
  stock: string;
};

export function emptyAddVariantDraft(
  kind: AddVariantKind = "color",
  defaults?: { price?: string; stock?: string },
): AddVariantDraft {
  return {
    kind,
    colorHex: "#e8a0b4",
    colorName: "",
    sizeCode: "",
    name: "",
    price: defaults?.price ?? "",
    stock: defaults?.stock ?? "0",
  };
}

type Props = {
  draft: AddVariantDraft;
  busy?: boolean;
  showKindPicker?: boolean;
  submitLabel?: string;
  secondaryLabel?: string;
  onChange: (next: AddVariantDraft) => void;
  onSubmit: () => void | Promise<void>;
  onSecondary?: () => void | Promise<void>;
  onCancel?: () => void;
};

export function AdminAddVariantForm({
  draft,
  busy = false,
  showKindPicker = true,
  submitLabel = "Guardar variante",
  secondaryLabel,
  onChange,
  onSubmit,
  onSecondary,
  onCancel,
}: Props) {
  return (
    <div
      style={{
        padding: 14,
        borderRadius: 14,
        border: "1px solid rgba(200,168,162,0.4)",
        background: "linear-gradient(180deg, #fff, #faf7f4)",
      }}
    >
      {showKindPicker ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn btn-sm ${draft.kind === "color" ? "btn-primary" : "btn-outline"}`}
            disabled={busy}
            onClick={() => onChange({ ...draft, kind: "color", sizeCode: "" })}
          >
            Color
          </button>
          <button
            type="button"
            className={`btn btn-sm ${draft.kind === "size" ? "btn-primary" : "btn-outline"}`}
            disabled={busy}
            onClick={() => onChange({ ...draft, kind: "size", colorHex: "#e8a0b4", colorName: "" })}
          >
            Tamaño
          </button>
        </div>
      ) : null}

      {draft.kind === "color" ? (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            Color
            <input
              type="color"
              value={draft.colorHex}
              disabled={busy}
              onChange={(e) => onChange({ ...draft, colorHex: e.target.value })}
            />
          </label>
          <input
            className="form-input"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="Nombre del color"
            value={draft.colorName}
            disabled={busy}
            onChange={(e) => onChange({ ...draft, colorName: e.target.value })}
          />
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          {PRODUCT_SIZE_CODES.map((size) => (
            <button
              key={size}
              type="button"
              className={`btn btn-sm ${draft.sizeCode === size ? "btn-primary" : "btn-outline"}`}
              disabled={busy}
              onClick={() => onChange({ ...draft, sizeCode: size })}
            >
              {size}
            </button>
          ))}
          <span style={{ fontSize: 12, color: "var(--text-muted)", alignSelf: "center" }}>
            Las fotos se heredan del producto principal (puedes cambiarlas después).
          </span>
        </div>
      )}

      <div className="form-grid" style={{ marginBottom: 10 }}>
        <div className="form-group">
          <label className="form-label">Nombre (opcional)</label>
          <input
            className="form-input"
            value={draft.name}
            disabled={busy}
            placeholder="Se completa solo si lo dejas vacío"
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Precio</label>
          <input
            className="form-input"
            type="number"
            value={draft.price}
            disabled={busy}
            onChange={(e) => onChange({ ...draft, price: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Stock</label>
          <input
            className="form-input"
            type="number"
            value={draft.stock}
            disabled={busy}
            onChange={(e) => onChange({ ...draft, stock: e.target.value })}
          />
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void onSubmit()}>
          {busy ? "Guardando…" : submitLabel}
        </button>
        {secondaryLabel && onSecondary ? (
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void onSecondary()}>
            {secondaryLabel}
          </button>
        ) : null}
        {onCancel ? (
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={onCancel}>
            Cancelar
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Selector inicial Color / Tamaño antes de mostrar el formulario. */
export function AdminVariantKindChooser({
  onPick,
}: {
  onPick: (kind: AddVariantKind) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>
        Añadir variante
      </button>
    );
  }
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>Tipo:</span>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => onPick("color")}>
        Color
      </button>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => onPick("size")}>
        Tamaño
      </button>
      <button type="button" className="btn btn-sm btn-outline" onClick={() => setOpen(false)}>
        Cancelar
      </button>
    </div>
  );
}
