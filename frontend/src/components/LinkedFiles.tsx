import { useRef, useState } from "react";
import { Attachment } from "../types";
import { attachmentDownloadUrl } from "../api";
import { formatFileSize } from "../format";
import { Icon } from "./icons";

// Files uploaded against one record (an RFI, ...), from the project's
// attachments list. Uploads go to the project's attachments too, linked to
// the record, so they also appear under Site & Records > Attachments.
export default function LinkedFiles({
  attachments,
  onUpload,
  onDelete,
  accept = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.dwg,.zip,.txt,.csv",
  label = "Files",
}: {
  attachments: Attachment[];
  onUpload?: (file: File) => Promise<unknown>;
  onDelete?: (attachment: Attachment) => Promise<void>;
  accept?: string;
  label?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length || !onUpload) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of files) await onUpload(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
        {onUpload && (
          <>
            <button data-edit
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
            >
              {uploading ? "Uploading…" : "+ Upload file"}
            </button>
            <input ref={fileInputRef} type="file" multiple accept={accept} onChange={handleFiles} className="hidden" />
          </>
        )}
      </div>
      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-xs rounded p-2 mb-1">{error}</div>
      )}
      {attachments.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">No files uploaded.</p>
      ) : (
        <ul className="space-y-1">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between text-xs">
              <a href={attachmentDownloadUrl(a.id)} className="text-blue-600 dark:text-blue-400 hover:underline truncate">
                {a.originalName}
              </a>
              <span className="flex items-center gap-2 shrink-0 ml-2">
                <span className="text-slate-500 dark:text-slate-400">{formatFileSize(a.size)}</span>
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(a)}
                    className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                    title="Delete"
                    aria-label={`Delete ${a.originalName}`}
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
