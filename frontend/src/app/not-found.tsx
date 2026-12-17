/**
 * Página 404 global do App Router: renderizada para qualquer URL que não
 * corresponda a uma rota existente, em qualquer área do sistema.
 * Oferece um único caminho de volta — a raiz "/", que por sua vez decide
 * entre o painel do papel autenticado e a tela de login.
 */

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Página não encontrada</h1>
      <p className="text-sm text-muted-foreground">
        O endereço não existe ou foi movido.
      </p>
      <Button asChild>
        <Link href="/">Voltar ao BioFlovit</Link>
      </Button>
    </main>
  );
}
