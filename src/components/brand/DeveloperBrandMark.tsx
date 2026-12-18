import type { ComponentProps } from "react";

export function DeveloperBrandMark(props: Omit<ComponentProps<"img">, "src" | "alt">) {
  return <img width={34} height={36} {...props} src="/pesaguard-brand-mark.svg" alt="" />;
}
