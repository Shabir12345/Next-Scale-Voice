# Next Scale Voice

Customizable AI voice agents powered by a local-first pipeline (Web Speech API → Ollama Llama 3.1 → SpeechSynthesis) with Supabase dashboards for developers and clients.

## Contents
- [Features](#features)
- [Tech stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Supabase setup](#supabase-setup)
- [Local AI runtime](#local-ai-runtime)
- [Available scripts](#available-scripts)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Roadmap ideas](#roadmap-ideas)

## Features
- Authenticated, role-aware dashboards (developer vs client) with Supabase Auth.
- Developer workspace for creating agents, assigning clients, managing tools, and tracking analytics.
- Client workspace with voice chat simulator, interaction log, and usage insights.
- Real-time updates via Supabase channels for agents, tools, and interactions.
- Local voice pipeline with graceful fallbacks when speech or Ollama is offline.
- Modular tool system with a mock calendar integration and structured tool execution logs.
- Switchable cloud LLM providers (OpenAI GPT-4o-mini or Google Gemini 1.5) with per-test overrides in the dashboard.

## Tech stack
- **Framework**: Next.js 16 (App Router) + React 19
- **Styling**: Tailwind CSS + shadcn/ui
- **Data/Auth**: Supabase (Postgres, Row Level Security, real-time)
- **AI**: Ollama (Llama 3.1 8B) for on-device inference
- **Forms/Validation**: React Hook Form + Zod
- **Charts**: Recharts
- **Testing**: Vitest + Testing Library

## Prerequisites
- Node.js 18+ and npm 9+
- Supabase project (free tier OK)
- Ollama installed locally with the `llama3.1` model pulled
- Chrome/Edge (best Web Speech API support)

## Quick start
1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment variables**
   ```bash
   cp env.example .env.local
   # or on Windows PowerShell
   Copy-Item env.example .env.local
   ```
   Fill in your Supabase keys and adjust `OLLAMA_BASE_URL` if Ollama listens on another port.  
   Optional extras:
   - Set `TRANSCRIPTION_API_URL`, `TRANSCRIPTION_API_KEY`, and `TRANSCRIPTION_MODEL` to proxy audio to a Whisper-compatible service.
   - Flip on `NEXT_PUBLIC_TRANSCRIPTION_ENABLED=true` (and optionally tweak `NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS`) to have the client prefer the high-accuracy transcription path before falling back to browser speech recognition.
   - Choose your cloud LLM provider by setting `LLM_PROVIDER=openai` (requires `OPENAI_API_KEY`) or `LLM_PROVIDER=gemini` (requires `GEMINI_API_KEY`). You can keep both keys handy and switch as needed without redeploying.
3. **Run the development server**
   ```bash
   npm run dev
   ```
   Visit [http://localhost:3000](http://localhost:3000). The middleware will redirect you to `/login` until you sign up.

## Supabase setup
1. **Create tables** in Supabase (SQL editor → Run):
   ```sql
   create table if not exists public.profiles (
     id uuid primary key references auth.users(id) on delete cascade,
     role text check (role in ('developer','client')) not null,
     display_name text,
     email text,
     created_at timestamp with time zone default now()
   );

   create table if not exists public.agents (
     id uuid primary key default gen_random_uuid(),
     name text not null,
     system_prompt text not null,
     voice_style jsonb default '{}'::jsonb,
     tools jsonb default '[]'::jsonb,
     client_id uuid references public.profiles(id) on delete set null,
     created_by uuid references public.profiles(id) on delete cascade,
     created_at timestamp with time zone default now(),
     updated_at timestamp with time zone default now()
   );

   create table if not exists public.interactions (
     id uuid primary key default gen_random_uuid(),
     agent_id uuid references public.agents(id) on delete cascade,
     input_text text not null,
     output_text text not null,
     tool_used text,
     metadata jsonb,
     created_at timestamp with time zone default now()
   );

   create table if not exists public.tools (
     id uuid primary key default gen_random_uuid(),
     name text unique not null,
     description text,
    config jsonb,
     created_at timestamp with time zone default now()
   );
   ```
2. **Replication**: Enable Realtime for `agents`, `profiles`, `interactions`, and `tools` tables.
3. **Row Level Security**: Enable RLS on each table and add policies, e.g.
   ```sql
   -- profiles: users can read their own profile
   create policy "profiles self read" on public.profiles
     for select using (auth.uid() = id);

   -- agents: developers see all, clients only see assigned
   create policy "agents developer read" on public.agents
     for select using (
       exists (
         select 1 from public.profiles p
         where p.id = auth.uid() and p.role = 'developer'
       )
     );

   create policy "agents client read" on public.agents
     for select using (client_id = auth.uid());
   ```
   Adjust insert/update/delete rules as needed for your rollout.
4. **Auth**: Enable Email + Google providers in Supabase Auth if desired.

## Local AI runtime
1. Install [Ollama](https://ollama.com/).
2. Pull the model the app expects:
   ```bash
   ollama pull llama3.1
   ```
3. Keep Ollama running (default `http://localhost:11434`). The app falls back to a mock response if it cannot reach the model, but logging still works.

## Optional transcription proxy
If you want higher-accuracy speech-to-text than the browser provides:
1. Point `TRANSCRIPTION_API_URL` at a Whisper-compatible endpoint (OpenAI, Deepgram, local server, etc.) and supply `TRANSCRIPTION_API_KEY`/`TRANSCRIPTION_MODEL`.
2. Enable the client flag `NEXT_PUBLIC_TRANSCRIPTION_ENABLED=true`. The voice chat will now upload microphone captures to `/api/transcriptions`, falling back to browser SpeechRecognition when the proxy is unavailable.
3. Adjust `NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS` if you need longer clips (defaults to 60 seconds).

## Available scripts
- `npm run dev` – start the Next.js app with hot reload.
- `npm run build` / `npm run start` – production build & launch.
- `npm run lint` – ESLint with zero-warning budget.
- `npm run typecheck` – TypeScript `--noEmit` verification.
- `npm run test` / `npm run test:watch` – Vitest unit/integration suite.
- `npm run check` – convenient `lint + typecheck + test` pipeline.
- `npm run format` – Prettier formatter.

## Testing
The Vitest suite covers voice utilities plus critical forms (agent configuration and tool creation) with realistic user flows. Run:
```bash
npm run test
```
Coverage reports (text, JSON summary, LCOV) are generated under `coverage/` after each run.

### Adding more tests
- Place component tests under `components/**/__tests__`.
- Place utility tests under `lib/__tests__`.
- Use the shared setup in `vitest.setup.ts` for Testing Library matchers.

## Project structure
```
app/                      # Next.js App Router routes (landing, auth, dashboards, APIs)
components/               # Reusable UI, dashboard widgets, voice/chat components
lib/                      # Supabase clients, env parsing, schemas, helpers
types/                    # Generated database types and shared interfaces
public/                   # Static assets
env.example               # Environment variable template
vitest.config.ts          # Test runner configuration
```

## Roadmap ideas
- Replace the mock calendar tool with a real Google Calendar integration (stored secrets in Supabase Vault).
- Add multi-agent support per client and allow clients to switch agents on their dashboard.
- Stream LLM responses from Ollama and add partial transcription subtitles.
- Expand analytics with funnel breakdowns, agent health metrics, and export automation.

---
Need help getting set up? Open an issue or reach out. Happy hacking! 🚀
