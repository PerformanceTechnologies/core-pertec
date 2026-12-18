import ListaContactos from "@/components/contactos/ListaContactos";
import { exigirAccesoContactos, listarContactos } from "@/lib/contactos";
import { paresDuplicados } from "@/lib/contactos-duplicados";

export default async function ContactosPage({ searchParams }: { searchParams: Promise<{ ver?: string; q?: string }> }) {
  const [, todos, { ver, q }] = await Promise.all([exigirAccesoContactos(), listarContactos(), searchParams]);
  return <ListaContactos todos={todos} ver={ver} q={q} repetidos={paresDuplicados(todos).length} />;
}
