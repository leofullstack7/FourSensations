# Emma — conocimiento y motor

Nombre público: **EMMA**. Los identificadores históricos `juli-*` se conservan por compatibilidad; no son la identidad de la asesora.

Chat libre: `chat-relevance.ts` exige una relación funcional entre la necesidad expresada y el producto. Recomienda hasta dos productos con necesidades distintas, sin completar cupos, sin perfumes salvo petición de fragancia y sin inferir daño solo por procesos químicos. Si no encuentra evidencia, pide precisión. Los candidatos de OpenAI pasan por el mismo filtro; el texto de la asesora no se utiliza como necesidad de la clienta.

Validación local: `npx tsx lib/emma/chat-relevance.test.ts` y `npx tsx lib/emma/acceptance.test.ts`. El cuestionario conserva su base P1, alternativa de lavado y Hair Mist opcional separado, conforme al instructivo.

Fuentes en `source/` (Excel + instructivo, oct 2026).

- `flow.ts` + `knowledge.ts`: motor + pack versionable.
- `explanations.ts`: copy «¿Por qué para mí?».
- Persistencia: `SiteSettings.data.emmaKnowledge` (borrador / publicado / historial).
- API admin: `PUT/GET /api/admin/emma/knowledge` (save, publish, restore, reset).
- API tienda: `GET /api/store/emma/knowledge`.
- Admin → **Centro de Emma**: simulador, editar borrador, publicar, historial.
