import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import App from "./App.tsx";
import "./index.css";

// Tras publicar una versión nueva, una pestaña abierta con la anterior pide partes que ya no
// existen (mapa 3D, Exportar, Limpieza): se recarga una vez para coger la nueva. Si vuelve a
// fallar enseguida, no se recarga otra vez y se ve el aviso de error de siempre.
window.addEventListener("vite:preloadError", (evento) => {
  const clave = "verdnatura-recarga-version";
  const ultima = Number(sessionStorage.getItem(clave) ?? 0);
  if (Date.now() - ultima < 30_000) return;
  evento.preventDefault();
  sessionStorage.setItem(clave, String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class" defaultTheme="system" storageKey="verdnatura-theme">
    <App />
  </ThemeProvider>,
);
