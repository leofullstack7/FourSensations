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
  /** Si se crea como subvariante de otra fila. */
  baseVariantId?: string;
  /** Prefijos bloqueados cuando se hereda el eje opuesto. */
  lockColor?: boolean;
  lockSize?: boolean;
};

export function emptyAddVariantDraft(
  kind: AddVariantKind = "color",
  defaults?: {
    price?: string;
    stock?: string;
    colorHex?: string;
    colorName?: string;
    sizeCode?: ProductSizeCode | "";
    baseVariantId?: string;
    lockColor?: boolean;
    lockSize?: boolean;
  },
): AddVariantDraft {
  return {
    kind,
    colorHex: defaults?.colorHex ?? "#e8a0b4",
    colorName: defaults?.colorName ?? "",
    sizeCode: defaults?.sizeCode ?? "",
    name: "",
    price: defaults?.price ?? "",
    stock: defaults?.stock ?? "0",
    baseVariantId: defaults?.baseVariantId,
    lockColor: defaults?.lockColor,
    lockSize: defaults?.lockSize,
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
  const showColor = draft.kind === "color" || draft.lockColor || Boolean(draft.colorName || draft.lockSize);
  const showSize = draft.kind === "size" || draft.lockSize || Boolean(draft.sizeCode) || draft.lockColor;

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
            disabled={busy || draft.lockColor || draft.lockSize}
            onClick={() => onChange({ ...draft, kind: "color", sizeCode: draft.lockSize ? draft.sizeCode : "" })}
          >
            Color
          </button>
          <button
            type="button"
            className={`btn btn-sm ${draft.kind === "size" ? "btn-primary" : "btn-outline"}`}
            disabled={busy || draft.lockColor || draft.lockSize}
            onClick={() =>
              onChange({
                ...draft,
                kind: "size",
                colorHex: draft.lockColor ? draft.colorHex : "#e8a0b4",
                colorName: draft.lockColor ? draft.colorName : "",
              })
            }
          >
            Tamaño
          </button>
        </div>
      ) : null}

      {draft.lockColor ? (
        <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-muted)" }}>
          Subvariante de tamaño para el color <strong>{draft.colorName || draft.colorHex}</strong>
        </p>
      ) : null}
      {draft.lockSize ? (
        <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-muted)" }}>
          Subvariante de color para el tamaño <strong>{draft.sizeCode}</strong>
        </p>
      ) : null}

      {(draft.kind === "color" || showColor) && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            Color
            <input
              type="color"
              value={draft.colorHex}
              disabled={busy || draft.lockColor}
              onChange={(e) => onChange({ ...draft, colorHex: e.target.value })}
            />
          </label>
          <input
            className="form-input"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="Nombre del color"
            value={draft.colorName}
            disabled={busy || draft.lockColor}
            onChange={(e) => onChange({ ...draft, colorName: e.target.value })}
          />
        </div>
      )}

      {(draft.kind === "size" || showSize) && (
        <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          {PRODUCT_SIZE_CODES.map((size) => (
            <button
              key={size}
              type="button"
              className={`btn btn-sm ${draft.sizeCode === size ? "btn-primary" : "btn-outline"}`}
              disabled={busy || draft.lockSize}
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
