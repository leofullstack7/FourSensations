import assert from "node:assert/strict";
import { buildAdvisorReply, buildAdvisorReplyForQuickPrompt, scoreProductsForQuery, buildAdvisorSearchQueryWithHistory } from "@/lib/ai-advisor";
import { generateStoreAdvisorReply } from "@/lib/server/store-advisor-openai";
import type { StoreProduct } from "@/lib/types/product";

const catalog = ["Dulce Renacer", "Sensación Primaveral", "Shine Gloss", "Fantasía Natural", "Kit Scalp Therapy", "Scrub Glow", "Kit Tentación Equilibrio", "Botanical", "Shots Capilares", "Tónico Secreto de Primavera", "Sweet Love", "Bloom Shine", "Golden Glow"].map((name, i) => ({
  id: String(i), name, brand: "Four Sensations", category: "cuidado-capilar", subcategory: /Sweet|Bloom|Golden/.test(name) ? "Hair Mist" : "Tratamientos",
  description: "Cabello capilar rutina brillo suavidad", tags: ["capilar", "brillo", "cabello"], price: 38000, originalPrice: null, rating: 5, reviews: 10, featuredInHome: true,
  badge: null, img: "", emoji: "", isNew: false, gallery: [],
} satisfies StoreProduct));
const names = (query: string) => scoreProductsForQuery(catalog, query).map((r) => r.product.name);
for (const query of ["Tengo frizz", "cabello seco", "se me está cayendo el cabello", "tengo caspa", "quiero brillo"]) {
  assert(!names(query).some((name) => /Sweet|Bloom|Golden/.test(name)), query);
  const reply = buildAdvisorReply(query, catalog);
  assert(reply.messages.flatMap((m) => m.productIds ?? []).length <= 2);
}
assert.deepEqual(names("tengo caspa").sort(), ["Kit Scalp Therapy", "Scrub Glow"].sort());
assert(!names("tengo cabello graso").includes("Botanical"));
assert.equal(names("tengo el cabello teñido").length, 0);
assert.equal(names("no tengo caspa").length, 0);
assert.equal(names("quiero algo para el cabello").length, 0);
assert(names("quiero perfume capilar").includes("Sweet Love"));
assert(names("quiero Dulce Renacer").includes("Dulce Renacer"));
const history = [{ role: "user" as const, text: "quiero perfume" }, { role: "bot" as const, text: "Sweet Love perfume capilar" }];
assert.equal(buildAdvisorSearchQueryWithHistory("Tengo caspa y acumulación", history), "Tengo caspa y acumulación");
assert(!buildAdvisorSearchQueryWithHistory("y para frizz", history).includes("Sweet Love"));
for (const id of ["hair", "frizz", "repair", "fall", "scalp"] as const) {
  const reply = buildAdvisorReplyForQuickPrompt(id, catalog);
  assert(reply.messages.flatMap((m) => m.productIds ?? []).length <= 2);
  assert(!reply.messages.some((m) => /\bjuli\b/i.test(m.text)));
}
assert.match(buildAdvisorReply("hola", catalog).messages[0]!.text, /EMMA/);

async function testLlmGuard() {
  const oldFetch = globalThis.fetch;
  const oldKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test";
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ text: "Soy Juli: usa perfume", productIds: ["10"] }) } }] })); };
  try {
    const reply = await generateStoreAdvisorReply({ message: "y esos?", history: [{ role: "user", text: "tengo frizz" }, { role: "bot", text: "Cuéntame más" }], products: catalog });
    assert(called, "se ejercita la respuesta LLM simulada");
    assert(!reply.messages.some((m) => /Juli|perfume/.test(m.text)));
    assert(!reply.messages.flatMap((m) => m.productIds ?? []).includes("10"));
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
  }
}
testLlmGuard().then(() => console.log("OK: relevancia, identidad, contexto, chips y barrera LLM"));
