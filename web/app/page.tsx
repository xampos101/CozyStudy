import Link from "next/link";
import Image from "next/image";
import { Timer, FileText, Users, Bot, Music, ListTodo } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50 font-sans">
      <main className="container mx-auto px-4 py-12">
        {/* Hero */}
        <section className="flex flex-col items-center text-center py-16 md:py-24">
          <Image
            src="/cozystudy.png"
            alt="CozyStudy"
            width={240}
            height={185}
            className="object-contain"
            priority
          />
          <h1 className="sr-only">CozyStudy</h1>
          <p className="mt-6 text-lg md:text-xl text-muted-foreground max-w-xl">
            Focus together. Pomodoro timers, shared notes, and a cozy place to get things done.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link href="/room">
              <Button size="lg" className="rounded-2xl bg-primary px-8 hover:bg-rust-brown-600">
                Try Demo Room
              </Button>
            </Link>
            <Link href="/login">
              <Button size="lg" variant="outline" className="rounded-2xl border-rust-brown-300 text-foreground">
                Sign in
              </Button>
            </Link>
          </div>
        </section>

        {/* Features */}
        <section className="py-16 border-t border-border/50">
          <h2 className="text-2xl font-semibold text-center text-rust-brown-900 mb-10">
            What you can do
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 max-w-4xl mx-auto">
            {[
              { icon: Timer, title: "Pomodoro timer", desc: "Focus sessions with breaks, synced across the room." },
              { icon: FileText, title: "Notes", desc: "Take and share notes. AI can help you summarize." },
              { icon: ListTodo, title: "Tasks", desc: "Track todos and estimates with pomodoro counts." },
              { icon: Users, title: "Study rooms", desc: "Join or create rooms and study together." },
              { icon: Bot, title: "AI assistant", desc: "Get help with your notes and study questions." },
              { icon: Music, title: "Spotify", desc: "Optional background music (when connected)." },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-sm transition-cozy hover:shadow-md"
              >
                <div className="rounded-xl bg-soft-peach p-3 w-fit text-primary">
                  <Icon className="size-6" />
                </div>
                <h3 className="mt-3 font-semibold text-foreground">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link href="/features">
              <Button variant="outline" className="rounded-xl">
                See all features
              </Button>
            </Link>
          </div>
        </section>

        {/* CTA */}
        <section className="py-16 text-center">
          <div className="rounded-3xl bg-soft-peach/60 border border-rust-brown-200 p-8 max-w-2xl mx-auto">
            <h2 className="text-xl font-semibold text-rust-brown-900">Ready to focus?</h2>
            <p className="mt-2 text-muted-foreground">
              Open the demo room to try the Pomodoro timer and panels without an account.
            </p>
            <Link href="/room" className="inline-block mt-4">
              <Button className="rounded-2xl bg-primary hover:bg-rust-brown-600">
                Open Demo Room
              </Button>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
