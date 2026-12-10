"use client";

import { useEffect } from "react";

/**
 * En pantallas táctiles, marca <html data-escribiendo> mientras hay un campo de texto enfocado
 * (o sea, con el teclado del celular abierto). Con eso, lo que va pegado abajo (la barra inferior,
 * el botón de subir y las barras de Guardar/Enviar, con la clase `oculta-al-escribir`) se esconde
 * y no tapa el campo en que se está escribiendo. Al cerrar el teclado vuelve a aparecer.
 */
export default function DetectorTeclado() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const raiz = document.documentElement;
    const esCampo = (el: Element | null) => {
      if (!el) return false;
      if (el instanceof HTMLTextAreaElement) return true;
      if (el instanceof HTMLInputElement) return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "hidden"].includes(el.type);
      return (el as HTMLElement).isContentEditable === true;
    };
    const entrar = (e: FocusEvent) => {
      if (esCampo(e.target as Element)) raiz.setAttribute("data-escribiendo", "");
    };
    // Al pasar de un campo a otro llega primero el «salir»: se espera un momento antes de mostrar de nuevo.
    const salir = () => {
      setTimeout(() => {
        if (!esCampo(document.activeElement)) raiz.removeAttribute("data-escribiendo");
      }, 120);
    };
    document.addEventListener("focusin", entrar);
    document.addEventListener("focusout", salir);
    return () => {
      document.removeEventListener("focusin", entrar);
      document.removeEventListener("focusout", salir);
      raiz.removeAttribute("data-escribiendo");
    };
  }, []);
  return null;
}
