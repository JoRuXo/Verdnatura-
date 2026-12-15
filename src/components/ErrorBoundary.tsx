import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { idiomaDeLaPantalla, tx } from "@/lib/idioma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = { children: ReactNode };
type State = { hasError: boolean; message: string };

class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message ?? "Error desconocido" };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Error capturado por ErrorBoundary", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const idioma = idiomaDeLaPantalla();

    return (
      <div className="mx-auto max-w-2xl py-10">
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-destructive">{tx(idioma, "La pantalla no ha podido cargarse", "This page could not load")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {tx(
                idioma,
                "La web sigue funcionando, pero esta sección ha encontrado un dato inesperado o un fallo puntual.",
                "The app still works, but something went wrong on this page. Tap “Reload”.",
              )}
            </p>
            {this.state.message && (
              <pre className="overflow-auto rounded-md bg-muted p-3 text-xs text-muted-foreground">
                {this.state.message}
              </pre>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => window.location.reload()}>{tx(idioma, "Recargar", "Reload")}</Button>
              <Button variant="outline" onClick={() => (window.location.href = "/")}>{tx(idioma, "Volver al inicio", "Back to start")}</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }
}

export default ErrorBoundary;
