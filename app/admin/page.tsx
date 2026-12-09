import { redirect } from "next/navigation";

// /admin n'a pas de page propre : le centre de commandement est /admin/command.
// Le middleware vérifie la session avant d'arriver ici.
export default function AdminIndexPage() {
  redirect("/admin/command");
}
