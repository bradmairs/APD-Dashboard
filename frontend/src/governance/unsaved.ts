import { useEffect } from "react";

// Forms with unsaved changes (sizing, a gateway assessment), so moving to
// another checklist tab or project can ask first instead of losing them.
const dirty = new Set<string>();

export function useUnsaved(key: string, isDirty: boolean) {
  useEffect(() => {
    if (isDirty) dirty.add(key);
    else dirty.delete(key);
    return () => {
      dirty.delete(key);
    };
  }, [key, isDirty]);
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);
}

export function confirmLeave(): boolean {
  return dirty.size === 0 || window.confirm("You have unsaved changes on this checklist. Leave without saving?");
}
