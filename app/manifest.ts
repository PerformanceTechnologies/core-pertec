import type { MetadataRoute } from "next";

// Para instalar el Core en el teléfono («Agregar a inicio»): se abre a pantalla completa, sin la
// barra del navegador, con el nombre, el color y el ícono del Core. Los íconos de 192 y 512 px salen
// de app/icon.png.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Core PERTEC",
    short_name: "Core",
    description: "Panel interno de PERTEC: finanzas, CRM, contratos, inventario y más.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf8f5",
    theme_color: "#faf8f5",
    lang: "es-CL",
    icons: [
      { src: "/iconos/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/iconos/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/iconos/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
