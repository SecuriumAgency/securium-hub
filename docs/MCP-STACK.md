# Stack MCP recommandée

Ce guide décrit les serveurs MCP à brancher dans Claude Code sur le poste Securium, et ce qui a été vérifié pour chacun.

## Règles

- **Secrets : jamais dans un fichier.** Les clés vivent dans les variables d'environnement de l'utilisateur Windows. Le fichier `.mcp.json` ne contient que des références `${NOM_VARIABLE}`. Si vous y écrivez une valeur, ajoutez `.mcp.json` à `.gitignore`.
- **Playwright : réservé au Cloud et à GitHub Actions.** Ne pas le lancer en local sur ce poste : c'est un navigateur par session, et la RAM est déjà sous pression.
- **Search Console en lecture seule.** Ne définissez pas `GSC_ALLOW_WRITE`.
- **Un serveur par besoin.** Chaque serveur ajoute des outils au contexte : n'activez que ceux que vous utilisez.

## Serveurs

| Besoin | Serveur | Source vérifiée | Variables | Statut |
|---|---|---|---|---|
| Positions Google, pages 11 à 20 | `mcp-server-gsc` 0.4.0 | npm, auteur `ahonn` : **communautaire, non développé par Google** | `GOOGLE_APPLICATION_CREDENTIALS` (compte de service), ou `GOOGLE_OAUTH_CLIENT_ID` et `GOOGLE_OAUTH_CLIENT_SECRET` | À valider au premier appel |
| Extraction des sites concurrents et chartes | `firecrawl-mcp` 3.42.0 | npm, dépôt `firecrawl/firecrawl-mcp-server` (officiel) | `FIRECRAWL_API_KEY` | Prêt |
| Recherche en direct | `@perplexity-ai/mcp-server` 1.5.0 | npm, dépôt `perplexityai/modelcontextprotocol` (officiel) | `PERPLEXITY_API_KEY` | Prêt |
| Abandons de formulaires | Serveur distant PostHog | **Non vérifié ici.** L'URL et la méthode d'authentification sont à confirmer dans la documentation PostHog | à confirmer | Non configuré |
| Gmail, agenda, Drive, Notion | Passerelle Composio | Le paquet `@composio/core` 0.32.0 existe, mais c'est un **SDK** et non un serveur MCP. L'URL du serveur MCP hébergé est à confirmer | à confirmer | Non configuré |
| Vidéos courtes (optionnel) | Higgsfield | **Non vérifié** | à confirmer | Non configuré |

Deux paquets ont été écartés volontairement : `@posthog/mcp` est un SDK de télémétrie pour serveurs MCP, et `posthog-mcp` est un projet communautaire qui demande une clé personnelle à large portée.

## Installation (Windows)

1. Copier `docs/mcp.example.json` vers `.mcp.json` à la racine du projet, ou dans la configuration de l'utilisateur.
2. Définir chaque variable dans l'environnement de l'utilisateur Windows, puis redémarrer Claude Code pour qu'elle soit prise en compte.
3. Vérifier la connexion avec `/mcp` dans Claude Code. Les serveurs `npx` sont lancés par `cmd /c` : sous Windows, `npx` seul ne démarre pas comme serveur stdio.
4. Faire un appel de lecture par serveur, puis noter la date du test ici.

La substitution `${NOM_VARIABLE}` dans `.mcp.json` dépend de la version de Claude Code : si la variable n'est pas résolue, `/mcp` l'affiche en erreur.
