import Link from "next/link";
import { ArrowRight, Mic, ShieldCheck, Sparkles, Waves } from "lucide-react";
import { Button } from "@/components/ui/button";

const featureCopy = [
  {
    title: "Local-first AI voice pipeline",
    description:
      "Run speech-to-text, Llama responses, and text-to-speech locally with Ollama and the Web Speech API.",
    icon: <Mic className="size-5 text-primary" />,
  },
  {
    title: "Role-aware multi-tenant dashboards",
    description:
      "Developers craft agents, assign them to clients, and monitor interactions in real time.",
    icon: <Waves className="size-5 text-primary" />,
  },
  {
    title: "Secure Supabase backbone",
    description:
      "Managed auth, row-level security, and analytics-ready logs keep every conversation safeguarded.",
    icon: <ShieldCheck className="size-5 text-primary" />,
  },
];

const heroStats = [
  { label: "Realtime latency", value: "<120ms" },
  { label: "Client workspaces", value: "42+" },
  { label: "Connected tools", value: "18" },
];

export default function HomePage() {
  return (
    <main className="relative isolate flex min-h-screen flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-x-0 top-0 h-[420px] bg-gradient-to-br from-primary/15 via-primary/5 to-accent/20 blur-[80px]" />
        <div className="absolute right-10 top-32 size-56 rounded-full bg-accent/30 blur-3xl" />
        <div className="absolute -left-20 bottom-10 size-72 rounded-full bg-primary/20 blur-3xl" />
      </div>

      <section className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-12 px-4 py-24 md:grid-cols-[1.1fr_0.9fr] md:px-8">
        <div className="space-y-8 text-balance text-center md:text-left">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-white/60 px-4 py-1 text-xs font-semibold uppercase tracking-wide text-primary backdrop-blur">
            <span className="size-2 rounded-full bg-primary shadow-[0_0_0_4px_rgba(48,106,255,0.15)]" />
            Next Scale Voice · Studio release
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            A modern command center for secure AI voice deployments.
          </h1>
          <p className="text-base text-muted-foreground sm:text-lg">
            Configure pipelines that mirror your logo&apos;s energy—bold, confident, uncompromising.
            Blend Ollama-powered reasoning, Supabase security, and client-facing dashboards into one
            elegant workspace.
          </p>
          <div className="flex flex-col items-center gap-4 sm:flex-row md:items-start">
            <Button asChild size="lg">
              <Link href="/signup" className="inline-flex items-center gap-2">
                Launch studio <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="backdrop-blur">
              <Link href="/login">I already have an account</Link>
            </Button>
          </div>
        </div>

        <div className="relative">
          <div className="absolute inset-0 rounded-[32px] bg-gradient-to-br from-primary/30 via-transparent to-accent/40 blur-2xl" />
          <div className="relative rounded-[32px] border border-white/60 bg-white/70 p-8 shadow-2xl shadow-primary/10 backdrop-blur">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-secondary/60 px-4 py-1 text-xs font-semibold uppercase tracking-wide text-secondary-foreground">
              <Sparkles className="size-4 text-primary" />
              Live agent orchestration
            </div>
            <p className="text-lg font-medium text-foreground">
              Synchronize speech, reasoning, and tooling in one canvas.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Assign guardrails, stream transcripts, and let clients interact with zero setup. Every
              pixel mirrors your brand&apos;s blue-to-green signature.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-4">
              {heroStats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-border/60 bg-white/80 p-4 text-center shadow-sm shadow-primary/5"
                >
                  <p className="text-2xl font-semibold text-primary">{stat.value}</p>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-white/60 bg-white/80 backdrop-blur">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-16 md:grid-cols-3 md:px-8">
          {featureCopy.map((feature) => (
            <div
              key={feature.title}
              className="group relative overflow-hidden rounded-2xl border border-border/80 bg-card/90 p-6 shadow-lg shadow-primary/5 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl"
            >
              <div className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                <div className="size-full bg-gradient-to-br from-primary/5 via-transparent to-accent/20" />
              </div>
              <div className="relative flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                {feature.icon}
              </div>
              <h3 className="mt-6 text-lg font-semibold text-foreground">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
