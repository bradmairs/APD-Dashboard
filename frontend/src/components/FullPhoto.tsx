import { useState } from "react";

// A photo opened full size: the preview, which is already here, fills in
// until the full one has arrived.
export default function FullPhoto({ src, preview, alt, className }: { src: string; preview: string; alt: string; className: string }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  return (
    <div className="flex flex-col items-center">
      {state !== "ready" && <img src={preview} alt={alt} className={className} />}
      <img
        src={src}
        alt={state === "ready" ? alt : ""}
        className={state === "ready" ? className : "hidden"}
        onLoad={() => setState("ready")}
        onError={() => setState("failed")}
      />
      {state !== "ready" && (
        <p className="mt-2 text-xs text-slate-200" role="status">
          {state === "loading" ? "Loading the full photo…" : "The full photo couldn't be loaded. This is the small copy."}
        </p>
      )}
    </div>
  );
}
