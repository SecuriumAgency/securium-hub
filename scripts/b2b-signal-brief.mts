// Brief de signaux d'achat B2B : mesure passive de quelques sites d'entreprises, puis brouillon de message à valider
// à la main. Rien n'est envoyé à un prospect : ce script ne contient aucun envoi d'e-mail ni de message LinkedIn.
//
//   npx tsx scripts/b2b-signal-brief.mts --input=data/b2b-signal-targets.local.json
//   npx tsx scripts/b2b-signal-brief.mts --input=... --send     (publie les brouillons sur Discord, pour validation)
//
// Entrée : une liste JSON de cibles (company, sector, city, url, contactName facultatif). Les fichiers d'entrée
// et de sortie doivent se terminer par .local.json : ils contiennent des noms de contacts et sont ignorés par Git.
// Discord : DISCORD_PROSPECTION_WEBHOOK_URL, lu dans l'environnement, jamais écrit dans un fichier.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { AuditRefusedError, runAudit } from "../lib/audit/run.ts";
import type { AuditReport } from "../lib/audit/types.ts";
import { fetchPage } from "../lib/audit/transport.ts";
import { buildSignalBrief, type BriefTarget, type SignalBrief } from "../lib/b2b/signal-brief.ts";

const TargetSchema = z.object({
  company: z.string().trim().min(1).max(120),
  sector: z.string().trim().max(80),
  city: z.string().trim().max(80),
  url: z.url().max(300),
  contactName: z.string().trim().max(80).optional(),
});
const InputSchema = z.array(TargetSchema).min(1).max(50);

const DISCORD_HOSTS = new Set(["discord.com", "discordapp.com", "canary.discord.com", "ptb.discord.com"]);
const PAUSE_AUDIT_MS = 3000;
const PAUSE_DISCORD_MS = 1200;

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, "").split("=");
    return [key, rest.join("=") || "true"];
  }),
);
const inputPath = args.get("input");
const outPath = args.get("out") ?? "data/b2b-signal-briefs.local.json";
const sender = args.get("sender");
const send = args.get("send") === "true";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!inputPath) fail("Indiquer --input=<fichier .local.json>.");
if (!inputPath.endsWith(".local.json") || !outPath.endsWith(".local.json")) {
  fail("Les fichiers d'entrée et de sortie doivent se terminer par .local.json (données personnelles, jamais versionnées).");
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Vérifie si le site publie un /llms.txt réel : pas une page HTML renvoyée à la place d'un 404.
async function hasLlmsTxt(report: AuditReport): Promise<boolean> {
  const origin = new URL(report.finalUrl ?? report.requestedUrl).origin;
  const outcome = await fetchPage(new URL("/llms.txt", origin));
  if (!outcome.ok || outcome.response.statusCode !== 200) return false;
  const body = outcome.response.body.trim();
  return body.length > 0 && !/^<(!doctype|html)/i.test(body);
}

async function briefFor(target: BriefTarget): Promise<SignalBrief> {
  let report: AuditReport;
  try {
    report = await runAudit(target.url);
  } catch (error) {
    const reason = error instanceof AuditRefusedError ? `cible refusée : ${error.message}` : "erreur pendant l'audit";
    return { status: "skipped", company: target.company, reason };
  }
  const llms = report.reachable ? await hasLlmsTxt(report) : false;
  return buildSignalBrief(target, report, llms, sender);
}

function formatForDiscord(brief: Extract<SignalBrief, { status: "ready" }>): string {
  const signals = brief.points.map((point) => point.label).join(" ; ");
  return [
    `**${brief.company}** : à valider avant tout envoi`,
    `Constats : ${signals}`,
    "```",
    brief.draft,
    "```",
  ].join("\n");
}

async function postToDiscord(webhook: string, content: string): Promise<void> {
  const response = await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(10_000),
  });
  // Seul le code de réponse sort : l'adresse du webhook ne doit jamais apparaître dans les journaux.
  if (!response.ok) throw new Error(`Discord a répondu ${response.status}`);
}

// Entrée : validée, et les erreurs ne montrent que le champ en cause, jamais sa valeur.
let rawInput: unknown;
try {
  rawInput = JSON.parse(await readFile(inputPath, "utf8"));
} catch {
  fail("Fichier d'entrée illisible ou JSON invalide.");
}
const parsed = InputSchema.safeParse(rawInput);
if (!parsed.success) {
  const fields = parsed.error.issues.map((issue) => `${issue.path.join(".") || "racine"} : ${issue.message}`);
  fail(`Liste de cibles invalide :\n${fields.join("\n")}`);
}

const briefs: SignalBrief[] = [];
for (const [index, target] of parsed.data.entries()) {
  if (index > 0) await sleep(PAUSE_AUDIT_MS);
  briefs.push(await briefFor(target));
}

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), briefs }, null, 2), "utf8");

const ready = briefs.filter((brief): brief is Extract<SignalBrief, { status: "ready" }> => brief.status === "ready");
console.log(`${briefs.length} cible(s) traitée(s) : ${ready.length} brouillon(s), ${briefs.length - ready.length} ignorée(s).`);
for (const brief of briefs) {
  if (brief.status === "skipped") console.log(`  - ${brief.company} : ignorée (${brief.reason})`);
  else console.log(`  - ${brief.company} : ${brief.points.length} constat(s)`);
}
console.log(`Sortie : ${outPath}`);

if (send) {
  const webhookRaw = process.env.DISCORD_PROSPECTION_WEBHOOK_URL?.trim();
  if (!webhookRaw) fail("DISCORD_PROSPECTION_WEBHOOK_URL n'est pas défini : rien n'a été publié.");
  const webhook = new URL(webhookRaw);
  if (webhook.protocol !== "https:" || !DISCORD_HOSTS.has(webhook.hostname)) {
    fail("DISCORD_PROSPECTION_WEBHOOK_URL doit être un webhook https de Discord : rien n'a été publié.");
  }
  let published = 0;
  for (const [index, brief] of ready.entries()) {
    if (index > 0) await sleep(PAUSE_DISCORD_MS);
    try {
      await postToDiscord(webhook.href, formatForDiscord(brief));
      published += 1;
    } catch (error) {
      console.error(`  ! publication impossible pour ${brief.company} : ${error instanceof Error ? error.message : "erreur"}`);
    }
  }
  console.log(`Publiés sur Discord pour validation : ${published} / ${ready.length}.`);
}
