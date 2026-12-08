import Image from "next/image";

export function InstitutionalFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container site-footer-inner">
        <Image src="/logo_bcrp_azul.png" alt="" width={36} height={36} className="site-footer-mark" />
        <span>Banco Central de Reserva del Perú</span>
        <span className="site-footer-department">Gerencia de Información y Análisis Económico</span>
      </div>
    </footer>
  );
}
