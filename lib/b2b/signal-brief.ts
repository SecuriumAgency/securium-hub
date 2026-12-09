// Brief de signaux d'achat B2B : jusqu'à trois constats mesurés sur le site d'une entreprise, et un message court à
// valider à la main. Module pur : la mesure (audit, /llms.txt) est faite par scripts/b2b-signal-brief.mts. Ici, on ne
// fait que choisir les constats et mettre en forme. Pas de constat mesuré, pas de brouillon : rien n'est inventé.
import type { AuditReport } from "../audit/types";

export type BriefTarget = {
  company: string;
  sector: string;
  city: string;
  url: string;
  contactName?: string;
};

export type SignalPoint = { label: string; evidence: string };

export type SignalBrief =
  | { status: "ready"; company: string; host: string; points: SignalPoint[]; subject: string; draft: string }
  | { status: "skipped"; company: string; reason: string };

// Seuils indicatifs : une seule mesure par site. Ils ne sont pas des verdicts.
export const TTFB_SLOW_MS = 800;
export const SECURITY_HEADERS_MISSING = 3;
export const MAX_POINTS = 3;

const DEFAULT_SENDER = "[Votre prénom]";

// Ordre de priorité : visibilité pour les assistants IA, puis performance, puis bases SEO, puis sécurité.
export function findSignals(report: AuditReport, llmsTxtPresent: boolean): SignalPoint[] {
  const points: SignalPoint[] = [];

  if (!llmsTxtPresent) {
    points.push({
      label: "llms.txt absent",
      evidence: "aucun fichier /llms.txt : la convention qui résume le site pour les assistants IA n'est pas en place.",
    });
  }

  const ttfb = report.performance?.ttfbMs;
  if (ttfb !== undefined && ttfb > TTFB_SLOW_MS) {
    points.push({ label: "réponse serveur lente", evidence: `premier octet reçu en ${ttfb} ms (mesure unique, indicative).` });
  }

  const seo = report.seo;
  if (seo) {
    if (!seo.title) points.push({ label: "balise title absente", evidence: "la page n'annonce aucun titre dans les résultats de recherche." });
    if (!seo.description) {
      points.push({ label: "meta description absente", evidence: "aucune description n'accompagne la page dans les résultats de recherche." });
    }
    if (seo.h1Count !== 1) {
      points.push({ label: "titre H1 incohérent", evidence: `${seo.h1Count} titre(s) H1 sur la page, un seul est attendu.` });
    }
  }

  if (!report.security.httpsSite) {
    points.push({ label: "site servi en HTTP", evidence: "la page n'est pas servie en HTTPS." });
  } else if (report.security.tls && !report.security.tls.trusted) {
    points.push({ label: "certificat non reconnu", evidence: "la chaîne de confiance du certificat n'est pas reconnue." });
  }

  const missing = report.security.headers.filter((header) => !header.present).length;
  if (missing >= SECURITY_HEADERS_MISSING) {
    points.push({
      label: "en-têtes de sécurité absents",
      evidence: `${missing} sur ${report.security.headers.length} en-têtes de sécurité manquent.`,
    });
  }

  return points;
}

// Brouillon court, sans argumentaire commercial : il ne cite que ce qui a été mesuré.
export function buildDraft(points: SignalPoint[], host: string, contactName?: string, sender = DEFAULT_SENDER): string {
  const greeting = contactName?.trim() ? `Bonjour ${contactName.trim()},` : "Bonjour,";
  const lines = points.map((point, index) => `${index + 1}. ${capitalize(point.evidence)}`);
  const count = points.length === 1 ? "un point concret" : `${points.length} points concrets`;
  return [
    greeting,
    "",
    `En regardant le site ${host}, j'ai relevé ${count} :`,
    ...lines,
    "",
    "Je peux vous envoyer le détail page par page, en deux lignes. Ça vous intéresse ?",
    "",
    sender,
  ].join("\n");
}

export function buildSignalBrief(target: BriefTarget, report: AuditReport, llmsTxtPresent: boolean, sender?: string): SignalBrief {
  if (!report.reachable) {
    return { status: "skipped", company: target.company, reason: "site injoignable : aucun constat mesurable" };
  }
  const points = findSignals(report, llmsTxtPresent).slice(0, MAX_POINTS);
  if (points.length === 0) {
    return { status: "skipped", company: target.company, reason: "aucun constat mesuré : pas de brouillon" };
  }
  const host = new URL(report.finalUrl ?? report.requestedUrl).hostname;
  return {
    status: "ready",
    company: target.company,
    host,
    points,
    subject: `Constat rapide sur ${host}`,
    draft: buildDraft(points, host, target.contactName, sender),
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
