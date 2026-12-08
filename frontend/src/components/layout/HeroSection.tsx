import Image from "next/image";

export function HeroSection() {
  return (
    <section className="hero-section">
      <div className="hero-circle hero-circle-one" aria-hidden="true" />
      <div className="hero-circle hero-circle-two" aria-hidden="true" />
      <div className="site-container hero-grid">
        <div className="hero-copy">
          <div className="hero-kicker"><span>PLATAFORMA INTERNA · PROCESO DOCUMENTAL</span><i /></div>
          <h1>GENERACIÓN DE NOTA DE ESTUDIOS Y ENLACES</h1>
          {/* <p>Centraliza la separación de cuadros y gráficos, la sustitución de marcadores en Word y la generación del PDF con enlaces BCRPData.</p> */}
          {/* <div className="hero-features" aria-label="Funcionalidades del generador">
            {features.map(({ label, Icon }) => <span key={label} className="hero-feature"><Icon size={16} strokeWidth={1.75} aria-hidden="true"/>{label}</span>)}
          </div> */}
        </div>
        <div className="hero-art">
          <Image src="/icono-blanco.png" alt="" width={145} height={145}
            className="hero-ne-logo" priority />
        </div>
      </div>
    </section>
  );
}
