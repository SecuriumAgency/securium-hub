import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/AdminNav";
import { AgentsControlRoom, type CockpitCard, type ProcessRow, type TelemetryRow } from "@/components/admin/AgentsControlRoom";
import type { TabItem } from "@/components/admin/AgentTabs";
import { LiveRefresh } from "@/components/admin/LiveRefresh";
import { PageHeader } from "@/components/admin/PageHeader";
import { AGENTS } from "@/lib/agents/registry";
import { agentState } from "@/lib/agents/status";
import { readStoredReport, STALE_AFTER_MS } from "@/lib/telemetry-store";

export const metadata: Metadata = {
  title: "Escadron Agents · Securium Core",
};

// Lue à chaque visite, derrière la session admin (middleware.ts) : le rapport du poste change en continu.
export const dynamic = "force-dynamic";

// Heure de Paris imposée : le Hub et le poste ne sont pas dans le même fuseau d'affichage.
const timeFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" });

export default async function AgentsPage() {
  const stored = await readStoredReport();
  const report = stored?.report ?? null;
  const stale = stored ? Date.now() - Date.parse(stored.receivedAt) > STALE_AFTER_MS : false;

  const cards: CockpitCard[] = AGENTS.map((agent) => ({ agent, state: agentState(agent, report, stale) }));
  const tabs: TabItem[] = cards.map(({ agent, state }) => ({
    id: agent.id,
    name: agent.name,
    icon: agent.icon,
    kind: agent.kind,
    status: state.status,
  }));
  // « En cours » : agents qui tournent, et agents hors du poste prêts entre deux runs (cf. lib/agents/status.ts).
  const running = cards.filter((card) => card.state.status === "running" || card.state.status === "ready").length;
  const failing = cards.filter((card) => card.state.status === "error").length;
  // Démon en ligne mais dernier passage en échec (crédits épuisés, SMTP refusé…) : compté à part, jamais caché.
  const lastFailed = cards.filter((card) => card.state.lastFailed).length;

  const processes: ProcessRow[] = (report?.pm2.processes ?? []).map((process) => ({
    name: process.name,
    status: process.status,
    restarts: process.restarts,
    upSince: process.upSince ? timeFormat.format(new Date(process.upSince)) : null,
  }));

  const telemetry: TelemetryRow = {
    receivedLabel: stored ? timeFormat.format(new Date(stored.receivedAt)) : null,
    stale,
    host: report?.host ?? null,
  };

  return (
    <main className="admin-shell min-h-dvh overflow-x-hidden bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:gap-8 md:p-6">
        <AdminNav />

        <PageHeader
          title="Escadron Agents"
          description={
            <>
              <span className="font-semibold tabular-nums text-foreground">{running}</span> en cours ·{" "}
              <span className="font-semibold tabular-nums text-foreground">{failing}</span> en erreur ·{" "}
              {lastFailed > 0 && (
                <>
                  <span className="font-semibold tabular-nums text-amber-400">{lastFailed}</span>{" "}
                  <span className="text-amber-400">dernier passage en échec</span> ·{" "}
                </>
              )}
              <span className="font-semibold tabular-nums text-foreground">{AGENTS.length}</span> agents au catalogue
            </>
          }
          live={<LiveRefresh seconds={15} />}
        />

        <AgentsControlRoom cards={cards} tabs={tabs} processes={processes} telemetry={telemetry} />
      </div>
    </main>
  );
}
