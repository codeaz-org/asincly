"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { MarkLoader } from "@/components/brand/loader";
import { Button } from "@/components/ui/button";

/** Submits its form, and stays disabled with a loader until the action finishes. */
export function SubmitButton({ children, disabled, ...props }: Omit<ComponentProps<typeof Button>, "type">) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={disabled || pending} aria-busy={pending} {...props}>
      {pending && <MarkLoader size="xs" className="[&_svg]:text-current" />}
      {children}
    </Button>
  );
}
