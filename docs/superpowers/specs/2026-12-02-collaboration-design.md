# Design — Real-time collaboration (multi-user editing)

Date : 2026-12-02 · Statut : proposition (non implémenté)

## Intention
Plusieurs utilisateurs éditent le même projet en même temps, chacun voit le curseur et les sélections des autres en temps réel.

## Approche recommandée : CRDT (Yjs) + WebSocket

### Architecture
1. **Document Yjs** : le `ProjectDocument` devient un document Yjs partagé. Chaque champ (screens, state, theme…) est une `Y.Map`. Les widgets sont des `Y.Map` dans une `Y.Array`.
2. **Serveur de sync** : un serveur WebSocket (`y-websocket` ou `hocuspocus`) maintient le document partagé et diffuse les mises à jour.
3. **Persistance** : le serveur écrit le snapshot Yjs dans Postgres/Redis toutes les 30 s (pas à chaque frappe).
4. **Client** : le studio utilise `Yjs + y-react` ; les Command existants deviennent des opérations Yjs (au lieu de `produce(immer)`, on écrit dans le `Y.Doc`).
5. **Présence** : les curseurs/sélections de chaque utilisateur sont des `Awareness` states (builtin Yjs).
6. **Auth** : le GitHub OAuth existant protège l'accès au document ; les permissions (owner/editor/viewer) sont dans un document séparé.

### Migration
Le `ProjectDocument` JSON actuel se convertit en Y.Doc avec un script de migration. Les exports et le codegen lisent le snapshot Yjs et le sérialisent en JSON (round-trip identique à aujourd'hui).

## Ce qui reste à décider
- Hébergement du serveur WebSocket (dans le conteneur Next.js ou un sidecar).
- Modèle de permissions (GitHub orgs ? invités par lien ?).
- Comment le codegen (actuellement synchrone, client-side) réagit aux changements distants.
