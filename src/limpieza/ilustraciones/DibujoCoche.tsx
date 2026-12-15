import { useId } from "react";
import { Car } from "lucide-react";
import { cn } from "@/lib/utils";
import { DIBUJOS, encuadre, type Ilustracion, type Zona } from "./catalogo";

/**
 * Dibujo de un vehículo. Con `zona`, se acerca a ella, la rodea y aclara lo demás.
 * Es de adorno (`aria-hidden`): el nombre del coche y del paso van siempre escritos al lado.
 * El fondo es claro también en modo oscuro: los vehículos son oscuros y no se verían.
 */
export function DibujoCoche({ ilustracion, zona, className }: { ilustracion: Ilustracion | null; zona?: Zona | null; className?: string }) {
  const id = useId();
  if (!ilustracion) {
    return (
      <span aria-hidden="true" className={cn("flex items-center justify-center bg-[#eef1ea] text-[#454a52]", className)}>
        <Car className="h-1/3 max-h-16 w-1/3" strokeWidth={1.5} />
      </span>
    );
  }
  const { url, caja: entero } = DIBUJOS[ilustracion];
  const { caja, circulo } = encuadre(ilustracion, zona);
  // El velo cubre de sobra lo que se vea alrededor del encuadre
  const velo = { x: entero[0] - entero[2], y: entero[1] - entero[3], width: entero[2] * 3, height: entero[3] * 3 };
  return (
    <svg aria-hidden="true" viewBox={caja.join(" ")} className={cn("bg-[#eef1ea]", className)}>
      <image href={url} x={entero[0]} y={entero[1]} width={entero[2]} height={entero[3]} />
      {circulo && (
        <>
          <mask id={id} maskUnits="userSpaceOnUse" {...velo}>
            <rect {...velo} fill="#fff" />
            <circle cx={circulo[0]} cy={circulo[1]} r={circulo[2]} fill="#000" />
          </mask>
          <rect {...velo} fill="#eef1ea" opacity={0.62} mask={`url(#${id})`} />
          <circle
            cx={circulo[0]}
            cy={circulo[1]}
            r={circulo[2]}
            fill="none"
            stroke="#3e7a1d"
            strokeWidth={13}
            className="animate-pulse motion-reduce:animate-none"
          />
        </>
      )}
    </svg>
  );
}
