/**
 * Un ZIP mínimo, sin compresión («store»), que se arma archivo por archivo y sale en stream.
 *
 * Sin compresión a propósito: casi todo lo que se descarga son PDF y fotos, que ya vienen
 * comprimidos; comprimirlos de nuevo gasta CPU para ahorrar nada. En stream porque una carpeta de
 * arranque completa pesa decenas de MB y no puede viajar como una sola respuesta en memoria.
 */

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(datos: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function fechaDos(d: Date): { hora: number; fecha: number } {
  return {
    hora: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    fecha: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export class EscritorZip {
  private desplazamiento = 0;
  private central: Uint8Array[] = [];
  private cantidad = 0;

  constructor(private readonly emitir: (trozo: Uint8Array) => void) {}

  agregar(nombre: string, datos: Uint8Array, fecha = new Date()) {
    const nombreBytes = new TextEncoder().encode(nombre);
    const crc = crc32(datos);
    const { hora, fecha: dia } = fechaDos(fecha);
    // Bit 11: el nombre va en UTF-8 (tildes y eñes se ven bien en Windows y Mac).
    const banderas = 0x0800;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, banderas, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, hora, true);
    local.setUint16(12, dia, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nombreBytes.length, true);
    local.setUint16(28, 0, true);

    const cabecera = new DataView(new ArrayBuffer(46));
    cabecera.setUint32(0, 0x02014b50, true);
    cabecera.setUint16(4, 20, true);
    cabecera.setUint16(6, 20, true);
    cabecera.setUint16(8, banderas, true);
    cabecera.setUint16(10, 0, true);
    cabecera.setUint16(12, hora, true);
    cabecera.setUint16(14, dia, true);
    cabecera.setUint32(16, crc, true);
    cabecera.setUint32(20, datos.length, true);
    cabecera.setUint32(24, datos.length, true);
    cabecera.setUint16(28, nombreBytes.length, true);
    cabecera.setUint32(42, this.desplazamiento, true);

    this.emitir(new Uint8Array(local.buffer));
    this.emitir(nombreBytes);
    this.emitir(datos);
    this.central.push(new Uint8Array(cabecera.buffer), nombreBytes);
    this.desplazamiento += 30 + nombreBytes.length + datos.length;
    this.cantidad++;
  }

  cerrar() {
    const inicio = this.desplazamiento;
    let largo = 0;
    for (const trozo of this.central) {
      this.emitir(trozo);
      largo += trozo.length;
    }
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true);
    fin.setUint16(8, this.cantidad, true);
    fin.setUint16(10, this.cantidad, true);
    fin.setUint32(12, largo, true);
    fin.setUint32(16, inicio, true);
    this.emitir(new Uint8Array(fin.buffer));
  }
}
