/**
 * Demo API client – mock implementations for CozyStudy when backend is not available.
 * Simulates network delay and returns mock data.
 */

import type { AuthResponse, UserPublic, LoginPayload, RegisterPayload } from "./api";
import {
  MOCK_USER,
  MOCK_STUDY_ROOMS,
  MOCK_TASKS,
  MOCK_NOTES,
  MOCK_CHAT_MESSAGES,
  type MockUser,
  type MockStudyRoom,
  type MockTask,
  type MockNote,
  type MockChatMessage,
} from "./mock-data";

const DEMO_DELAY_MS = 250;

function delay(ms: number = DEMO_DELAY_MS): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toUserPublic(u: MockUser): UserPublic {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    full_name: u.full_name,
    avatar_url: u.avatar_url,
    is_active: u.is_active,
    is_verified: u.is_verified,
    created_at: u.created_at,
  };
}

/** Demo login – accepts any credentials and returns mock user. */
export async function demoLogin(payload: LoginPayload): Promise<AuthResponse> {
  void payload;
  await delay();
  return {
    access_token: "demo-access-token",
    token_type: "bearer",
    user: toUserPublic(MOCK_USER),
  };
}

/** Demo register – accepts any payload and returns mock user. */
export async function demoRegister(payload: RegisterPayload): Promise<AuthResponse> {
  void payload;
  await delay();
  return {
    access_token: "demo-access-token",
    token_type: "bearer",
    user: toUserPublic(MOCK_USER),
  };
}

/** Get current user (demo). */
export async function demoGetMe(): Promise<UserPublic> {
  await delay();
  return toUserPublic(MOCK_USER);
}

/** Get demo study rooms. */
export async function demoGetRooms(): Promise<MockStudyRoom[]> {
  await delay();
  return [...MOCK_STUDY_ROOMS];
}

/** Get single room by id. */
export async function demoGetRoom(roomId: string): Promise<MockStudyRoom | null> {
  await delay();
  return MOCK_STUDY_ROOMS.find((r) => r.id === roomId) ?? null;
}

/** Get demo tasks. */
export async function demoGetTasks(): Promise<MockTask[]> {
  await delay();
  return [...MOCK_TASKS];
}

/** Get demo notes. */
export async function demoGetNotes(): Promise<MockNote[]> {
  await delay();
  return [...MOCK_NOTES];
}

/** Get demo chat messages for a room. */
export async function demoGetChatMessages(roomId: string): Promise<MockChatMessage[]> {
  void roomId;
  await delay();
  return [...MOCK_CHAT_MESSAGES];
}
