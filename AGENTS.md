<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

<!-- AGENT-MEMORY:BEGIN -->
## Project rules (CurtainFlow CRM)
- All CRM pages live under the pathless `src/routes/_app` layout, which guards sign-in and staff role; `/` redirects to `/dashboard`. Why: one shell and one auth gate for every module.
- Data is read client-side with React Query + the browser Supabase client (RLS enforces roles); no SSR loaders for private data. Why: the session lives in browser storage.
- Simple modules are configs for `components/crm/resource-page.tsx` (list/search/filter/sort/CRUD/CSV); complex screens (quotation editor, order, invoice, customer) are custom routes. Why: one tested CRUD path instead of many copies.
- `lib/constants.ts` WRITE_ROLES must mirror the database RLS role lists; UI hides actions the database would reject. Why: keep UI and policies in sync.
- Quote line/total maths lives in database triggers; `lib/quote-calc.ts` mirrors it for previews and is unit-tested. Why: database stays the source of truth.
- PDFs are generated in the browser with jspdf, loaded via dynamic import in `lib/pdf.ts`. Why: keeps it out of SSR.
<!-- AGENT-MEMORY:END -->
