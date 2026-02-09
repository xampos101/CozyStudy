"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { useIsDemoMode } from "@/lib/demo-context";
import { aiChat } from "@/lib/api";

interface AIPanelProps {
  roomId?: string;
}

export function AIPanel({ roomId }: AIPanelProps) {
  const isDemoMode = useIsDemoMode();
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || isDemoMode) return;
    setLoading(true);
    setError(null);
    setResponse(null);
    try {
      const res = await aiChat({ prompt: prompt.trim() });
      setResponse(res.response);
      setPrompt("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get response");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="text-rust-brown-950 flex h-full flex-col rounded-3xl p-4 shadow-xl">
      <h2 className="mb-4 text-lg font-semibold">AI Assistant</h2>
      {isDemoMode ? (
        <p className="text-sm text-rust-brown-950/70">
          Switch to Live mode to chat with the AI assistant.
        </p>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="mb-4 flex gap-2">
            <Input
              placeholder="Ask about your notes or study tips..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="rounded-xl flex-1"
              disabled={loading}
            />
            <Button
              type="submit"
              disabled={loading || !prompt.trim()}
              size="sm"
              className="rounded-xl"
            >
              {loading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                "Send"
              )}
            </Button>
          </form>
          {error && (
            <p className="mb-2 text-sm text-destructive">{error}</p>
          )}
          {response && (
            <ScrollArea className="flex-1 pr-4">
              <Card className="rounded-2xl border-rust-brown-200">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm font-medium">AI Response</CardTitle>
                </CardHeader>
                <CardContent className="whitespace-pre-wrap py-0 px-4 pb-3 text-sm text-rust-brown-950/80">
                  {response}
                </CardContent>
              </Card>
            </ScrollArea>
          )}
        </>
      )}
    </div>
  );
}
