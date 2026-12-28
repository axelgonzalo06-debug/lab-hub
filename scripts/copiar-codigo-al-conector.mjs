// Copia js/codigo.js dentro del conector (que se publica pegando un solo archivo en Supabase).
// Uso: npm run conector
import { readFileSync, writeFileSync } from "node:fs";

const raiz = new URL("../", import.meta.url).pathname;
const destino = raiz + "supabase/functions/labhub-mcp/index.ts";

export function conCopia(conector, codigo) {
  // El comentario del principio es para quien edita js/codigo.js
  const limpio = codigo.slice(codigo.indexOf("const ZIP_MAX_ENTRADA")).replace(/^export /gm, "").trimEnd();
  return conector.replace(/(\/\/ >>> copia de .*\n)[\s\S]*?(\/\/ <<< fin de la copia)/, (_, a, b) => `${a}${limpio}\n${b}`);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  writeFileSync(destino, conCopia(readFileSync(destino, "utf8"), readFileSync(raiz + "js/codigo.js", "utf8")));
}
