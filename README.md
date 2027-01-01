# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/37e227e1-0d67-4515-b064-99c243036534

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/37e227e1-0d67-4515-b064-99c243036534) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

You need Node.js 22 and [bun](https://bun.sh) 1.4.4. `bun.lock` is the only lockfile: `npm install` ignores it and writes a second one, which the unit tests refuse.

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
bun install --frozen-lockfile

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- TanStack Start and TanStack Router (React 19, pages rendered on the server)
- Vite and TypeScript
- Tailwind CSS and shadcn-ui
- Supabase (database, sign-in, edge functions)

## Environment variables

None are needed to run the site. The committed `.env` holds the public Supabase address and publishable key. The server's own secrets are set in Lovable and in Supabase, never in this repository.

## Checks before you push

```sh
npm run checks                # every check GitHub runs that needs no secret
npm run checks -- types unit  # the ones you name
npm run checks -- --list      # their names
```

The workflows call the same script, `scripts/checks.sh`. `functions` needs Deno, `sql` a throwaway PostgreSQL 16, `database` PostgreSQL 17 or nix. A check that cannot run counts as failed.

The build also writes `src/routeTree.gen.ts` and `supabase/functions/mcp/index.ts`. Commit them when they change. Browser tests: `tests/e2e/README.md`. Database changes: `docs/MIGRATION_HISTORY.md`.

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/37e227e1-0d67-4515-b064-99c243036534) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/tips-tricks/custom-domain#step-by-step-guide)
