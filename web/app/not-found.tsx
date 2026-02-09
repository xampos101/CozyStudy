import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gradient-to-br from-soft-peach-50 via-card to-carrot-orange-50">
      <h1 className="text-2xl font-bold text-rust-brown-900">Page not found</h1>
      <p className="text-muted-foreground">
        The page you are looking for does not exist.
      </p>
      <Link href="/">
        <Button className="rounded-xl">Go to Home</Button>
      </Link>
    </div>
  );
}
