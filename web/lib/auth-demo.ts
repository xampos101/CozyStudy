/**
 * Demo auth helpers – no real API, session lives in DemoProvider state.
 */

const DEMO_SESSION_KEY = "cozystudy-demo-session";

export interface DemoSession {
  user: { id: string; email: string; username: string };
  at: number;
}

export function getStoredDemoSession(): DemoSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as DemoSession;
    if (!data?.user?.id || !data?.at) return null;
    return data;
  } catch {
    return null;
  }
}

export function setStoredDemoSession(session: DemoSession): void {
  try {
    localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearStoredDemoSession(): void {
  try {
    localStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    // ignore
  }
}
