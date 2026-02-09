/**
 * Mock data for CozyStudy demo mode.
 * Used when running without backend API.
 */

export interface MockUser {
  id: string;
  email: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

export type TaskStatus = "TODO" | "IN_PROGRESS" | "COMPLETED";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

export interface MockTask {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  pomodoro_estimate: number | null;
  created_at: string;
  completed_at: string | null;
}

export interface MockNote {
  id: string;
  title: string;
  content: string;
  content_type: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface MockRoomParticipant {
  id: string;
  username: string;
  full_name: string | null;
  is_online: boolean;
}

export interface MockStudyRoom {
  id: string;
  owner_id?: string;
  name: string;
  description: string | null;
  max_participants: number;
  is_public: boolean;
  participants: MockRoomParticipant[];
  current_pomodoro_minutes: number;
  current_pomodoro_seconds: number;
  room_code: string;
  created_at: string;
}

export interface MockChatMessage {
  id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
}

export interface MockPomodoroSession {
  id: string;
  duration_minutes: number;
  session_type: "pomodoro" | "short_break" | "long_break";
  started_at: string;
  completed_at: string | null;
  is_completed: boolean;
}

export const MOCK_USER: MockUser = {
  id: "demo-user-1",
  email: "demo@cozystudy.com",
  username: "DemoUser",
  full_name: "Demo Student",
  avatar_url: null,
  is_active: true,
  is_verified: true,
  created_at: new Date().toISOString(),
};

export const MOCK_TASKS: MockTask[] = [
  {
    id: "task-1",
    title: "Complete math homework",
    description: "Chapters 5–7, exercises 1–20",
    status: "IN_PROGRESS",
    priority: "HIGH",
    due_date: new Date(Date.now() + 86400000).toISOString(),
    pomodoro_estimate: 4,
    created_at: new Date().toISOString(),
    completed_at: null,
  },
  {
    id: "task-2",
    title: "Review physics notes",
    description: "Kinematics and dynamics",
    status: "TODO",
    priority: "MEDIUM",
    due_date: null,
    pomodoro_estimate: 2,
    created_at: new Date().toISOString(),
    completed_at: null,
  },
  {
    id: "task-3",
    title: "Read chapter 3 – History",
    status: "COMPLETED",
    priority: "LOW",
    description: null,
    due_date: new Date(Date.now() - 86400000).toISOString(),
    pomodoro_estimate: 3,
    created_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  },
];

export const MOCK_NOTES: MockNote[] = [
  {
    id: "note-1",
    title: "Physics – Newton's Laws",
    content: `# Newton's Laws of Motion

## First Law (Inertia)
An object remains at rest or in uniform motion unless acted upon by a force.

## Second Law
F = ma. Force equals mass times acceleration.

## Third Law
For every action there is an equal and opposite reaction.`,
    content_type: "markdown",
    tags: ["physics", "mechanics"],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "note-2",
    title: "Math – Quadratic Equations",
    content: `# Quadratic Equations

General form: ax² + bx + c = 0

**Quadratic formula:**
x = (-b ± √(b² - 4ac)) / 2a

Discriminant: Δ = b² - 4ac`,
    content_type: "markdown",
    tags: ["math", "algebra"],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "note-3",
    title: "Quick reminder",
    content: "Coffee break at 15:00. Submit assignment by Friday.",
    content_type: "markdown",
    tags: [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

export const MOCK_ROOM_PARTICIPANTS: MockRoomParticipant[] = [
  { id: "demo-user-1", username: "DemoUser", full_name: "Demo Student", is_online: true },
  { id: "p2", username: "StudyBuddy", full_name: "Alex", is_online: true },
  { id: "p3", username: "NightOwl", full_name: "Maria", is_online: false },
];

export const MOCK_STUDY_ROOMS: MockStudyRoom[] = [
  {
    id: "room-1",
    owner_id: "demo-user-1",
    name: "Study Session #1",
    description: "Evening focus session",
    max_participants: 10,
    is_public: true,
    participants: MOCK_ROOM_PARTICIPANTS,
    current_pomodoro_minutes: 25,
    current_pomodoro_seconds: 0,
    room_code: "COZY-A1B2",
    created_at: new Date().toISOString(),
  },
  {
    id: "room-2",
    owner_id: "demo-user-1",
    name: "Weekend Marathon",
    description: "Long study session with breaks",
    max_participants: 5,
    is_public: false,
    participants: [MOCK_ROOM_PARTICIPANTS[0]],
    current_pomodoro_minutes: 15,
    current_pomodoro_seconds: 30,
    room_code: "COZY-X9Y8",
    created_at: new Date().toISOString(),
  },
];

export const MOCK_CHAT_MESSAGES: MockChatMessage[] = [
  { id: "msg-1", user_id: "p2", username: "StudyBuddy", content: "Starting the timer!", created_at: new Date(Date.now() - 120000).toISOString() },
  { id: "msg-2", user_id: "demo-user-1", username: "DemoUser", content: "Let's focus for 25 min", created_at: new Date(Date.now() - 60000).toISOString() },
  { id: "msg-3", user_id: "p3", username: "NightOwl", content: "Good luck everyone 👍", created_at: new Date(Date.now() - 30000).toISOString() },
];

export const MOCK_POMODORO_SESSIONS: MockPomodoroSession[] = [
  {
    id: "pomo-1",
    duration_minutes: 25,
    session_type: "pomodoro",
    started_at: new Date(Date.now() - 600000).toISOString(),
    completed_at: new Date().toISOString(),
    is_completed: true,
  },
  {
    id: "pomo-2",
    duration_minutes: 5,
    session_type: "short_break",
    started_at: new Date().toISOString(),
    completed_at: null,
    is_completed: false,
  },
];
