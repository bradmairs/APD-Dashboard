import { useEffect, useRef, useState } from "react";
import { Attachment } from "../types";
import { attachmentDownloadUrl, attachmentPreviewUrl } from "../api";
import FullPhoto from "./FullPhoto";
import { Icon } from "./icons";

// Images attached to one task: small thumbnails under the task, each opening
// full size, with a button to add more. Only images can be attached.
export function TaskImageButton({ onAttach }: { onAttach: (file: File) => Promise<void> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) {
          setError(`${file.name} isn't an image`);
          continue;
        }
        await onAttach(file);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't attach the image");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <button data-edit
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="icon-btn disabled:opacity-50"
        title={error ?? (busy ? "Attaching…" : "Attach image")}
        aria-label="Attach image"
      >
        <Icon name="camera" className={`w-4 h-4 ${error ? "text-red-600 dark:text-red-400" : ""}`} />
      </button>
    </>
  );
}

export function TaskImageStrip({
  images,
  onDelete,
}: {
  images: Attachment[];
  onDelete?: (image: Attachment) => Promise<void>;
}) {
  const [open, setOpen] = useState<Attachment | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (images.length === 0) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2 mt-1.5">
        {images.map((img) => (
          <button
            key={img.id}
            type="button"
            onClick={() => setOpen(img)}
            className="w-14 h-14 rounded border border-slate-200 dark:border-slate-600 overflow-hidden bg-slate-100 dark:bg-slate-700 hover:ring-2 hover:ring-blue-400"
            title={img.originalName}
            aria-label={`View ${img.originalName}`}
          >
            <img src={attachmentPreviewUrl(img.id)} alt={img.originalName} loading="lazy" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4 animate-fade-in"
          onClick={() => setOpen(null)}
          role="dialog"
          aria-label={open.originalName}
        >
          <div onClick={(e) => e.stopPropagation()}>
            <FullPhoto
              src={attachmentDownloadUrl(open.id)}
              preview={attachmentPreviewUrl(open.id)}
              alt={open.originalName}
              className="max-w-full max-h-[80vh] rounded shadow-xl"
            />
          </div>
          <div className="mt-3 flex items-center gap-4 text-sm text-white" onClick={(e) => e.stopPropagation()}>
            <span className="truncate max-w-[50vw]">{open.originalName}</span>
            <a href={attachmentDownloadUrl(open.id)} className="underline">
              Download
            </a>
            {onDelete && (
              <button
                type="button"
                className="underline text-red-300"
                onClick={async () => {
                  await onDelete(open);
                  setOpen(null);
                }}
              >
                Delete
              </button>
            )}
            <button type="button" className="underline" onClick={() => setOpen(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
