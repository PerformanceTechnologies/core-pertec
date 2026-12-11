import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";

const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Core | PERTEC",
  description: "Panel interno de administración de aplicaciones — Performance Technologies.",
  // Instalado en el iPhone («Agregar a inicio»): abre como app, con la barra de estado sobre el fondo.
  appleWebApp: { capable: true, title: "Core", statusBarStyle: "default" },
};

// «cover»: la página usa toda la pantalla del iPhone y los márgenes seguros (env(safe-area-inset-*))
// pasan a valer de verdad; sin esto valen 0 y la barra inferior queda pegada a la rayita del iPhone.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // El color de la barra del navegador / de estado en el celular: el fondo crema (y tinta en oscuro).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#171411" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${barlow.variable} ${barlowCondensed.variable} h-full antialiased`}
    >
      <head>
        {/* Sin esto, el tema oscuro guardado recién se aplicaría después de
            hidratar React -- un parpadeo visible de claro a oscuro en cada
            carga. Corre antes del primer paint, sincrónico, fuera de React. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('core-tema')==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}",
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-crema text-tinta">{children}</body>
    </html>
  );
}
