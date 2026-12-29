"use client";
import { useEffect, useRef, useState } from "react";
import Run from "./Run";
import { restore, lot } from "./fleet";

export default function Game({
  userId,
  onBack,
}: {
  userId: string;
  onBack: () => void;
}) {
  const key = "drift-pro:v1:" + userId;
  const ref = useRef<HTMLDialogElement>(null);
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(key) ?? "{}";
      const f = restore(raw);
      if (f.active !== -1 && (!lot[f.active] || !f.cars[f.active])) return null;
      return raw;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onBack}
      aria-label="Drift Run Pro"
      style={{
        margin: 0,
        border: 0,
        padding: 0,
        background: "#061717",
        color: "white",
        width: "100%",
        maxWidth: "100%",
        height: "100dvh",
        maxHeight: "100dvh",
        overflow: "hidden",
        overscrollBehavior: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset:
            "env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)",
        }}
      >
        {initial === null ? (
          <div className="p-6">
            Your local garage could not be opened. Check browser storage and try
            again.
            <button className="block p-4" onClick={onBack}>
              Back to Play
            </button>
          </div>
        ) : (
          <Run
            initial={initial}
            exit={async () => onBack()}
            store={async (raw) => localStorage.setItem(key, raw)}
          />
        )}
      </div>
    </dialog>
  );
}
