import { cn } from "@/lib/utils";
import { cambiarIdioma, IDIOMAS, useIdiomaElegido } from "@/lib/idioma";

/** «Español | English», siempre a la vista: cada botón en su propio idioma, para que lo encuentre quien no lee el otro. */
export function SelectorIdioma({ className }: { className?: string }) {
  const elegido = useIdiomaElegido();
  return (
    <div role="group" aria-label="Idioma / Language" className={cn("flex gap-2", className)}>
      {IDIOMAS.map(({ id, nombre }) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={elegido === id}
          onClick={() => cambiarIdioma(id)}
          className={cn(
            "min-h-11 flex-1 rounded-full border-2 px-4 text-sm font-semibold transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            elegido === id ? "border-marca-lima-oscuro bg-primary/15 text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          {nombre}
        </button>
      ))}
    </div>
  );
}
