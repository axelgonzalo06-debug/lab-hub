// Código de los sitios: revisa el .zip en el navegador ANTES de subirlo y lo rearma sin
//  - archivos con claves (.env, certificados…): nunca van al hub
//  - relleno que se regenera solo (node_modules, .git, .next…): solo suma peso
// El conector (supabase/functions/labhub-mcp/index.ts) lleva una copia de este archivo, porque se
// publica pegando un solo archivo: si cambia algo acá, correr `npm run conector` para actualizarla.
// Trabaja sobre el índice del .zip, sin descomprimir nada. No mira el contenido de los
// archivos: una clave escrita adentro del código no se detecta.

const ZIP_MAX_ENTRADA = 300 * 1024 * 1024; // antes de limpiar
const ZIP_MAX_SUBIDA = 50 * 1024 * 1024; // tope por archivo del plan gratis de Supabase

const CARPETAS_RELLENO = new Set(["node_modules", ".git", ".next", ".vercel", ".turbo", "__MACOSX"]);
const esRelleno = (ruta) => ruta.split(/[/\\]/).some((x) => CARPETAS_RELLENO.has(x) || x === ".DS_Store");

function esClave(ruta) {
  const n = ruta.split(/[/\\]/).pop().toLowerCase();
  if (/^\.env.*\.(example|sample|template|ejemplo)$/.test(n)) return false; // plantillas sin valores
  return (
    /^\.env($|[.\-_])/.test(n) ||
    [".envrc", ".dev.vars", "credentials.json"].includes(n) ||
    /^id_(rsa|dsa|ecdsa|ed25519)$/.test(n) ||
    /\.(pem|key|p12|pfx|jks|keystore)$/.test(n) ||
    /service[-_]?account.*\.json$/.test(n)
  );
}

const zipRoto = () => new Error("no se pudo leer el .zip. Volvé a comprimir la carpeta y probá de nuevo.");

// Lee el índice: [{ ruta, carpeta, ficha (su renglón del índice), parte (sus bytes en el .zip) }]
export function leerZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Fin del índice: está al final, a lo sumo seguido de un comentario
  let fin = bytes.length - 22;
  const tope = Math.max(0, fin - 0xffff);
  while (fin >= tope && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < tope) throw zipRoto();
  const total = v.getUint16(fin + 10, true);
  const indice = v.getUint32(fin + 16, true);
  if (total === 0xffff || indice === 0xffffffff) throw new Error("el .zip tiene demasiados archivos. Sacale la carpeta node_modules y probá de nuevo.");

  const entradas = [];
  for (let i = 0, pos = indice; i < total; i++) {
    if (pos + 46 > fin || v.getUint32(pos, true) !== 0x02014b50) throw zipRoto();
    const nombre = v.getUint16(pos + 28, true);
    const largo = 46 + nombre + v.getUint16(pos + 30, true) + v.getUint16(pos + 32, true);
    const desde = v.getUint32(pos + 42, true);
    if (pos + largo > fin || desde + 30 > indice || v.getUint32(desde, true) !== 0x04034b50) throw zipRoto();
    const ruta = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nombre));
    entradas.push({ ruta, desde, carpeta: /[/\\]$/.test(ruta), ficha: bytes.slice(pos, pos + largo) });
    pos += largo;
  }
  // Cada archivo ocupa desde su comienzo hasta el del siguiente
  entradas.sort((a, b) => a.desde - b.desde);
  entradas.forEach((e, i) => (e.parte = bytes.subarray(e.desde, entradas[i + 1]?.desde ?? indice)));
  return entradas;
}

// Arma un .zip con esas entradas, tal como están comprimidas
export function armarZip(entradas) {
  let largoDatos = 0;
  let largoIndice = 0;
  for (const e of entradas) {
    new DataView(e.ficha.buffer).setUint32(42, largoDatos, true);
    largoDatos += e.parte.length;
    largoIndice += e.ficha.length;
  }
  const cierre = new Uint8Array(22);
  const c = new DataView(cierre.buffer);
  c.setUint32(0, 0x06054b50, true);
  c.setUint16(8, entradas.length, true);
  c.setUint16(10, entradas.length, true);
  c.setUint32(12, largoIndice, true);
  c.setUint32(16, largoDatos, true);
  const archivo = new Blob([...entradas.map((e) => e.parte), ...entradas.map((e) => e.ficha), cierre], { type: "application/zip" });
  if (archivo.size > ZIP_MAX_SUBIDA) throw new Error(`el código pesa ${pesoDe(archivo.size)} y el máximo es 50 MB. Sacale videos o imágenes pesadas.`);
  return archivo;
}

// Devuelve { archivo: Blob, claves: [rutas sacadas], cantidad: archivos que quedaron }
export async function limpiarZip(original) {
  if (original.size > ZIP_MAX_ENTRADA) throw new Error("el .zip es muy pesado. Sacale la carpeta node_modules y probá de nuevo.");
  const utiles = leerZip(new Uint8Array(await original.arrayBuffer())).filter((e) => !esRelleno(e.ruta));
  const claves = utiles.filter((e) => !e.carpeta && esClave(e.ruta)).map((e) => e.ruta);
  const quedan = utiles.filter((e) => e.carpeta || !esClave(e.ruta));
  const cantidad = quedan.filter((e) => !e.carpeta).length;
  if (!cantidad) throw new Error("el .zip no tiene archivos de código.");
  return { archivo: armarZip(quedan), claves, cantidad };
}

export function pesoDe(b) {
  return b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
