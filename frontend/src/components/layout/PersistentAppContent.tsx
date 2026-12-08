"use client";

import { usePathname } from "next/navigation";
import { GeneratorPage } from "@/components/generator/GeneratorPage";

/** Keep generator state (including selected File objects and results) alive while switching views. */
export function PersistentAppContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const showingTraceability = pathname.startsWith("/trazabilidad");

  return <>
    <div style={{ display: showingTraceability ? "none" : undefined }} aria-hidden={showingTraceability}>
      <GeneratorPage />
    </div>
    {children}
  </>;
}
