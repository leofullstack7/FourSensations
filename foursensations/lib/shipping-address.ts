/** Una sola lectura de los datos guardados; sin recortar complementos ni referencias. */
export function readShippingAddress(value: unknown) {
  const address = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const values = (...keys: string[]) => [...new Set(keys.flatMap((key) => typeof address[key] === "string" && (address[key] as string).trim() ? [(address[key] as string).trim()] : []))].join(" · ");
  const line1 = values("line1", "address", "street", "direccion", "addressLine1");
  const line2 = values("line2", "addressLine2", "apartment", "tower", "building", "complement", "addressExtra", "additionalInfo");
  const neighborhood = values("neighborhood", "barrio");
  const city = values("city", "ciudad");
  const region = values("region", "state", "departamento");
  const postalCode = values("postalCode", "zip", "codigoPostal");
  const notes = values("reference", "instructions", "deliveryInstructions", "notes");
  return { line1, line2, neighborhood, city, region, postalCode, notes,
    full: [line1 || (typeof value === "string" ? value : ""), line2, neighborhood, city, region, postalCode, notes].filter(Boolean).join(", "),
  };
}
