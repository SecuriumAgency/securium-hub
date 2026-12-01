// Top mémoire des processus PM2 du poste, et part de la RAM hôte. Lecture seule.
//   npm run pm2:status-ram            (15 premières lignes)
//   npm run pm2:status-ram -- --top=30
//
// `pm2 jlist` contient aussi l'environnement de chaque processus, où sont les clés. Ce script n'en lit et n'en
// affiche que le nom, le statut, la mémoire, le processeur et le nombre de redémarrages.
import { spawnSync } from "node:child_process";
import os from "node:os";

const topArg = process.argv.find((arg) => arg.startsWith("--top="));
const top = Math.max(1, Number(topArg?.split("=")[1] ?? 15) || 15);

// Commande constante, sans argument variable : pm2 est un .cmd sous Windows, d'où le shell.
const result = spawnSync("pm2 jlist", { encoding: "utf8", shell: true });
if (result.error || result.status !== 0 || !result.stdout) {
  console.error("pm2 jlist indisponible : PM2 est-il installé et démarré sur ce poste ?");
  process.exit(1);
}

let apps;
try {
  apps = JSON.parse(result.stdout);
} catch {
  console.error("Sortie de pm2 jlist illisible.");
  process.exit(1);
}

const MB = 1024 * 1024;
const rows = apps
  .map((app) => {
    const env = app.pm2_env ?? {};
    return {
      name: String(app.name ?? "?"),
      status: String(env.status ?? "?"),
      mb: (app.monit?.memory ?? 0) / MB,
      cpu: app.monit?.cpu ?? 0,
      restarts: env.restart_time ?? 0,
    };
  })
  .sort((a, b) => b.mb - a.mb);

const pad = (value, width) => String(value).padEnd(width);
const padLeft = (value, width) => String(value).padStart(width);

console.log(`Processus PM2 : ${rows.length} (${rows.filter((row) => row.status === "online").length} en ligne)\n`);
console.log(`${pad("Nom", 34)}${pad("Statut", 12)}${padLeft("Mo", 8)}${padLeft("CPU %", 8)}${padLeft("Redém.", 9)}`);
for (const row of rows.slice(0, top)) {
  console.log(
    `${pad(row.name, 34)}${pad(row.status, 12)}${padLeft(row.mb.toFixed(0), 8)}${padLeft(row.cpu, 8)}${padLeft(row.restarts, 9)}`,
  );
}
if (rows.length > top) console.log(`… ${rows.length - top} autres (--top=${rows.length} pour tout voir)`);

const fleetMb = rows.reduce((sum, row) => sum + row.mb, 0);
console.log(`\nTotal mesuré par PM2 : ${fleetMb.toFixed(0)} Mo.`);
console.log("0 Mo : PM2 ne mesure pas ce processus (enveloppe cmd.exe, par exemple).");

const totalGb = os.totalmem() / 1024 ** 3;
const usedPct = (1 - os.freemem() / os.totalmem()) * 100;
console.log(`RAM hôte : ${usedPct.toFixed(0)} % utilisée sur ${totalGb.toFixed(1)} Go.`);
