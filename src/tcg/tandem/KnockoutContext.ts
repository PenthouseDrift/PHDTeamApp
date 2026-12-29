import { createContext, type ComponentProps } from "react";
import type { Knockout } from "./KnockoutGame";

// The host supplies in-session deck data and callbacks, but never imports the private game.
export const KnockoutContext = createContext<ComponentProps<typeof Knockout> | null>(null);
