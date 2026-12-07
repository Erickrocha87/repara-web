---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: []
---

# Painel do servidor (desktop)

Scope: every screen of the staff panel (Entrar, Fila, Demanda, Alterar situação, Unir, Revisão, Mapa) and their states. Visitor mode: Operate. The citizen app shares the brand and the change-highlight rule.

Audience and task: municipal servers in an office, daytime, desktop monitor, long sessions; decide what to act on, register the official protocol, close demands, fix groupings. Constraints: PRODUCT.md, the panel spec (AC-1..AC-30), `docs/API_CONTRACT.md` (no address from the backend yet; search by code, protocol or number; reopening needs a one-line reason; review has Reprocessar).

Unresolved: address source (backend sends none yet); "people follow" counter is undefined; "changed since your last visit" needs a stored last-visit snapshot (none in the contract; can be kept in the browser).

## Direction contract

THESIS: The existing Repara look, refined: institutional green for action, a calm light canvas, and the sun from the logo spent only on what changed since the server's last visit. Familiar panel patterns stay; the finish is in precise details (status by color and shape, category colors shared with the citizen app, tabular numerals).

OWN-WORLD: Ground #F4F6F5, ink #16201D, white panels with a 1px #E3E8E6 line and 14px corners; brand green #0B7A58 only for primary actions, focus ring and selection (active nav on #E2F1EA with #075C42 text); sun #F2A516 only for "changed" tags, rows and map rings; status pills with color and shape together (Aberta amber ring, Em andamento blue half circle, Resolvida green check, Rejeitada gray slashed circle); category tiles in their own hues (buraco #C9500C, esgoto #0A6A94, poste #6442C2, dejeto #7A5718); error red #B42318 only for errors; Figtree 400 to 800, tabular numerals for positions, codes and protocols; logo = green rounded tile, white outlined pin, sun bar.

STORY: The server opens the queue, sees in sun what rose or entered since the last visit, opens the demand, registers the protocol or fixes the grouping, and marks changes as seen. The citizen sees the same category colors and status shapes on the map and on their report.

FIRST VIEWPORT: White sidebar with the logo, the active item in light green; "Fila de demandas" with the search on the right; a change strip ("Desde ontem, 17:40") with "Marcar como vistas"; tabs and filter chips; the table with Posição (sun tags on changed rows), Problema (category tile), Local, Relatos (sorted), Em aberto, Situação, Protocolo oficial.

FORM: owner's pick "D · Atual refinada" over the Quadro challenger on 2026-12-02 (it reverses the same day's pick of Quadro); the Quadro change-highlight idea is kept in sun.

FINISH: definitive mockups in the canvas https://claude.ai/artifact/QAGVX3mAH8tL7799nAZMV3, including a "Sistema visual" board; DESIGN.md is still to be written from it.
