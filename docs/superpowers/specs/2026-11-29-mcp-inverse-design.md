# Design — MCP inversé : Claude Code local pilote le studio déployé

Date : 2026-11-29 · Statut : approuvé · implémenté (T035)

## Intention

Le studio peut être déployé sur un serveur, mais les projets restent dans le navigateur (IndexedDB). L'utilisateur veut que **Claude Code installé sur sa machine** puisse piloter l'éditeur ouvert dans le navigateur : lister les écrans, créer des écrans/widgets, renommer, exporter le projet. La direction est inversée par rapport au pont MCP actuel : c'est Claude qui se connecte au studio, pas le studio qui appelle un serveur MCP.

## Contraintes

- Les documents vivent dans IndexedDB (`src/core/persistence/idb-storage.ts`) ; le serveur déployé ne peut pas les lire.
- Règle du dépôt : local-first pour le MVP, pas de service externe ni de base côté serveur.
- Claude Code 2.1.332 supporte `claude mcp add --transport http <name> <url> --header "Authorization: Bearer …"`.
- Les mutations doivent passer par les commandes de l'éditeur (`src/core/commands`) pour rester annulables.

## Approches considérées

1. **Relais via l'onglet ouvert (retenue)** — le serveur expose MCP en HTTP et relaie chaque appel vers l'onglet connecté en SSE. Aucun déplacement de données, aucun service supplémentaire, compatible avec un studio déployé. Inconvénient : l'onglet doit rester ouvert.
2. **Base de projets côté serveur** — donner au serveur une copie autoritaire du document. Écartée : casse local-first, nécessite migration et authentification multi-utilisateurs.
3. **Wrapper stdio local** — un script local parle au serveur déployé. Écartée : ne résout pas l'accès au document du navigateur et ajoute une installation locale.

## Design

### Transport et appariement

- Variable serveur `STUDIO_MCP_TOKEN` (secret partagé). Le même token est saisi une fois dans l'UI (stocké dans `localStorage`) et passé à Claude Code dans l'en-tête `Authorization: Bearer <token>`.
- `GET /api/bridge/stream?token=…` (SSE) : l'onglet s'abonne ; le serveur garde un registre en mémoire `token → connexion`. Une seule connexion active par token (la dernière gagne).
- `POST /api/bridge/respond` `{token, requestId, ok, result?|error?}` : l'onglet renvoie le résultat d'un appel d'outil.
- `POST|GET /api/mcp/server` : endpoint MCP Streamable HTTP JSON-RPC 2.0 (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`). Le token est vérifié en temps constant. Pas de session MCP persistante côté serveur ; chaque requête est indépendante.

### Outils MCP exposés

| Outil | Entrée | Effet dans l'onglet |
|---|---|---|
| `studio_status` | — | Nom du projet, nombre d'écrans/variables, état du relais |
| `list_screens` | — | `[{id, name, widgetCount}]` |
| `get_project_summary` | — | Écrans, variables, fonctions, composants, connexions |
| `add_screen` | `{name}` | `addScreen()` via `run()` |
| `add_widget` | `{screenId, type, props?, parentId?}` | `insertNode()` via `run()` ; type et props validés par les schémas existants |
| `rename_screen` | `{screenId, name}` | `renameScreen()` via `run()` |
| `export_project` | — | Document JSON validé (`parseProject`) |

Les arguments sont validés avec Zod avant d'être envoyés au navigateur. Aucun outil n'exécute de Dart arbitraire ni ne touche aux secrets.

### Côté navigateur

- Hook `useMcpBridge()` monté dans le shell de l'éditeur : ouvre le flux SSE quand un token est configuré, écoute `{type:"tool_call", id, name, args}`, exécute l'outil via le store (`useEditorStore.getState().run`) et POSTe le résultat.
- Indicateur de connexion dans la barre d'outils / panneau AI, avec le token saisi et un bouton pour le copier.
- Reconnexion automatique avec backoff simple ; timeout de 60 s par appel d'outil.

### Sécurité

- Token obligatoire sur les trois endpoints ; comparaison en temps constant ; token jamais journalisé.
- Le serveur ne stocke aucun document, seulement des promesses en attente (TTL 60 s).
- CORS explicite sur l'endpoint MCP ; le SSE est même origine.
- Non-goals : pas de multi-utilisateur, pas d'accès aux fichiers locaux, pas de commandes shell.

## Vérification

- Tests unitaires : parser JSON-RPC, validation des outils, registre du relais, appariement de requêtes.
- Test UI : le hook exécute un appel et publie la réponse.
- Manuel : `STUDIO_MCP_TOKEN=… pnpm dev`, ouvrir le studio, saisir le token, puis `claude mcp add --transport http studio http://localhost:3000/api/mcp/server --header "Authorization: Bearer …"` et demander à Claude « liste les écrans puis ajoute un écran Panier ».
- `typecheck`, `lint`, suite Vitest complète.

## Ce qui reste au builder

Le choix du nom de fichier du hook et l'emplacement exact de l'indicateur dans la barre d'outils sont des détails d'implémentation.
