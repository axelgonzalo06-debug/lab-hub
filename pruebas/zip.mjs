// Arma y lee .zip mínimos (sin comprimir) para las pruebas
import { crc32 } from "node:zlib";

export function zipDe(archivos) {
  const datos = [];
  const indice = [];
  let desde = 0;
  for (const [ruta, texto] of Object.entries(archivos)) {
    const n = Buffer.from(ruta);
    const t = Buffer.from(texto);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc32(t), 14);
    local.writeUInt32LE(t.length, 18);
    local.writeUInt32LE(t.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    local.copy(central, 6, 4, 30); // mismos datos, corridos dos bytes
    central.writeUInt16LE(20, 4);
    central.writeUInt32LE(desde, 42);
    datos.push(local, n, t);
    indice.push(central, n);
    desde += 30 + n.length + t.length;
  }
  const i = Buffer.concat(indice);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(archivos).length, 8);
  fin.writeUInt16LE(Object.keys(archivos).length, 10);
  fin.writeUInt32LE(i.length, 12);
  fin.writeUInt32LE(desde, 16);
  return Buffer.concat([...datos, i, fin]);
}

export function nombresDe(bytes) {
  const b = Buffer.from(bytes);
  const fin = b.length - 22;
  const nombres = [];
  for (let i = 0, p = b.readUInt32LE(fin + 16); i < b.readUInt16LE(fin + 10); i++) {
    const n = b.readUInt16LE(p + 28);
    nombres.push(b.toString("utf8", p + 46, p + 46 + n));
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return nombres.join();
}
