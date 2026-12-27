"use client";

import { useSyncExternalStore } from "react";
import { send } from "@/lib/api";
import type { Person } from "@/lib/types";

/**
 * "You" is a name remembered by this browser. It labels comments and new tasks.
 * It is not an account and does not protect anything.
 */
const KEY = "projects:me";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function useMe(): Person | null {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Person;
  } catch {
    return null;
  }
}

export async function saveMe(name: string): Promise<Person> {
  const person = await send<Person>("POST", "/api/people", { name });
  try {
    localStorage.setItem(KEY, JSON.stringify(person));
  } catch {
    // Private browsing can block storage; the name then lasts for this action only.
  }
  listeners.forEach((l) => l());
  return person;
}
