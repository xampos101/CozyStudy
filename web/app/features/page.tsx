import Link from "next/link";
import { Timer, FileText, ListTodo, Users, Bot, Music } from "lucide-react";
import { Button } from "@/components/ui/button";

const features = [
  {
    icon: Timer,
    title: "Pomodoro timer",
    description: "25-minute focus sessions with 5-minute breaks. Syncs across everyone in the room so you stay in rhythm.",
  },
  {
    icon: FileText,
    title: "Notes",
    description: "Create and organize notes. Share to the forum or keep them private. AI can help summarize and answer questions.",
  },
  {
    icon: ListTodo,
    title: "Tasks",
    description: "Track todos with priority and status. Estimate effort in pomodoros and mark progress.",
  },
  {
    icon: Users,
    title: "Study rooms",
    description: "Create or join rooms with a code. See who’s online and work together in real time.",
  },
  {
    icon: Bot,
    title: "AI assistant",
    description: "Ask questions about your notes and get study tips. Context-aware and rate-limited for fair use.",
  },
  {
    icon: Music,
    title: "Spotify",
    description: "Connect your account and play focus playlists without leaving the app (optional).",
  },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <div className="container mx-auto px-4 py-12">
        <h1 className="text-3xl font-bold text-rust-brown-900 md:text-4xl">Features</h1>
        <p className="mt-2 text-muted-foreground">
          Everything you need for focused study sessions.
        </p>

        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="rounded-2xl border border-rust-brown-200 bg-card p-6 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="rounded-xl bg-soft-peach p-3 w-fit text-primary">
                <Icon className="size-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-foreground">{title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-wrap gap-4">
          <Link href="/room">
            <Button className="rounded-2xl bg-primary hover:bg-rust-brown-600">Try demo room</Button>
          </Link>
          <Link href="/">
            <Button variant="outline" className="rounded-2xl border-rust-brown-300">
              Back to home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
