"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn } from "lucide-react";

export function InstitutionalHeader() {
  const pathname = usePathname();
  const inHistory = pathname.startsWith("/trazabilidad");

  return (
    <header className="institutional-header">
      <div className="site-container header-inner">
        <div className="header-brand">
          <Image src="/logo_v2.png" alt="Generador Nota de Estudios" width={1920} height={819} className="brand-mark" priority />
        </div>
        <div className="header-actions">
          <nav className="header-navigation" aria-label="Navegación principal">
            <Link href="/generador" className={`header-nav-link ${!inHistory ? "header-nav-link-active" : ""}`} aria-current={!inHistory ? "page" : undefined}>Generador</Link>
            <Link href="/trazabilidad" className={`header-nav-link ${inHistory ? "header-nav-link-active" : ""}`} aria-current={inHistory ? "page" : undefined}>Trazabilidad</Link>
          </nav>
          <button className="header-login" disabled title="El inicio de sesión se implementará en una etapa posterior">
            Ingresar <LogIn size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
