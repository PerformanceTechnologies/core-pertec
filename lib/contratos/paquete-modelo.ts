/** Opciones del ZIP de documentos de la nómina (las comparten la pantalla y la descarga). */

export const ORDENES_DE_PAQUETE = ["documento", "trabajador", "plano"] as const;
export type OrdenDePaquete = (typeof ORDENES_DE_PAQUETE)[number];

export const NOMBRES_DE_PAQUETE = ["rut-nombre", "nombre-rut", "nombre", "numero-nombre"] as const;
export type NombreDePaquete = (typeof NOMBRES_DE_PAQUETE)[number];

/** Los documentos que se piden para un arranque. */
export const CODIGOS_DE_ARRANQUE = ["contrato_anexo", "firma_riosh", "odi_irl"];
