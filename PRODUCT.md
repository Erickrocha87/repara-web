# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Servidor público municipal** (primary user of this repo): a city employee who works the queue of urban problems reported by citizens, on a desktop browser during office hours. Their job is to decide what to act on first, register the official protocol number issued by the responsible department, close demands, and fix grouping mistakes (merge, split, change category, review doubtful matches).
- **Cidadão** (secondary audience, served by the separate Flutter app in `../repara`): reports a problem with photos and location, optionally anonymous, and follows its progress. Shares the same brand as the panel.

## Product Purpose

Repara turns scattered citizen reports into one prioritized queue. Independent reports of the same problem are grouped into a single demand, so the city sees how many people reported it, how long it has been open, and where it is. Success means servers act on the most reported, oldest problems first, every action is traceable to a named server, and citizens see the official protocol once work starts.

## Positioning

The grouping mechanism: each new report is compared with nearby open demands of the same category by location, image and description signals, and grouped automatically only when confidence is high. Doubtful cases go to a human review queue instead of being guessed. The queue is ordered by independent reports, not by who shouts loudest.

## Operating Context

- Desktop web panel, login restricted to registered servers (e-mail and password, or Google).
- Real tests are run by the author in an MVP for the TCC. The product must not be tied to one city: the current example municipality is Capão da Canoa (RS); multi-municipality support is planned for a V2.
- Official protocol numbers come from the city's own departments; their format is not standardized.

## Capabilities and Constraints

- Queue of demands ordered by independent reports, then age; filters by situation, category, neighborhood; search by address, protocol or code.
- Demand detail with reports (photos, description, GPS precision, distance to demand center, origin tag), lifecycle and status history.
- Change status: Aberta → Em andamento (requires official protocol) → Resolvida or Rejeitada (both close the demand). Allowed transitions come from the backend.
- Merge demands (same category, open, nearest first), split a report into a new demand, correct a report's category.
- Grouping review: 0..N candidate demands per report, signals Localização, Imagem, Descrição and Combinado as percentages; decisions "É o mesmo problema" / "São problemas diferentes"; 409 when another server already decided.
- Map of open demands with the same filters as the queue.
- Categories today: Buraco, Esgoto, Poste caído, Dejeto.
- Undecided: city-specific branding (V2), how many people "follow" a demand, protocol format.

## Brand Commitments

- The name **Repara** stays.
- Logo, colors and typography are open; whatever is chosen applies to both the panel and the citizen app.
- The panel must not imitate any city's official visual identity; the city name appears only as context ("Prefeitura de …").

## Evidence on Hand

- No real usage numbers, testimonials or partner claims exist yet. Example data in mockups must be presented as example data; never invent metrics, adoption or endorsements.
- Specs: `docs/specs/` and `../repara/docs/specs/2026-11-22-painel-gestor-web.md` (acceptance criteria AC-1..AC-30).

## Product Principles

1. The queue decides the day: the most reported, oldest problems surface first, with no hidden reordering.
2. Show the evidence, never invent it: signals, photos and history come from data; explanatory text the backend does not produce is not shown.
3. Every action has a name on it: status changes, merges and reviews are recorded with the server who made them.
4. When unsure, ask a human: doubtful groupings go to review instead of being silently merged.
5. Not tied to one city: nothing in the product hardcodes a single municipality.

## Accessibility & Inclusion

Everything works by keyboard with a visible focus ring; tables use `<th scope>`; color is never the only signal; text meets WCAG AA contrast (AC-29).
