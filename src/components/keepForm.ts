"use client";
import { startTransition, type FormEvent } from "react";

/**
 * React 19 empties a form after its action runs, so one bad field wiped everything typed.
 * Submitting through this keeps the values on screen; the action still runs the same way.
 */
export function keepValues(dispatch: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(form));
  };
}
