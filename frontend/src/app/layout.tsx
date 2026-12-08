import type { Metadata } from "next";
import { PersistentAppContent } from "@/components/layout/PersistentAppContent";
import "./globals.css";

export const metadata: Metadata = {
  title: "Generador de Nota de Estudios | BCRP",
  description: "Interfaz institucional para generación de cuadros, gráficos y documentos Word de Notas de Estudios.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" data-scroll-behavior="smooth">
      <body><PersistentAppContent>{children}</PersistentAppContent></body>
    </html>
  );
}
