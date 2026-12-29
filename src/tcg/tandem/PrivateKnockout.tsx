"use client";

import { useContext } from "react";
import { Knockout } from "./KnockoutGame";
import { KnockoutContext } from "./KnockoutContext";

// Only the authenticated server page supplies this slot to the game host.
export function PrivateKnockout() {
  const props = useContext(KnockoutContext);
  return props ? <Knockout {...props} /> : null;
}
