"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

/** Muestra el acceso para volver arriba solo después de bajar lo suficiente. */
export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setVisible(window.scrollY > 450);
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  const goTop = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <div className="ne-back-to-top-slot">
      {visible && (
        <button
          type="button"
          className="ne-back-to-top"
          onClick={goTop}
          aria-label="Volver al inicio de la página"
          title="Volver arriba"
        >
          <ArrowUp size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
    
