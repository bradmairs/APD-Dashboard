import { trimHref, useTrimRecordUrl } from "../trim";

// A TRIM record number, link or path: a link when it can be opened (see
// trim.ts), otherwise the reference as plain text.
export default function TrimRef({ value, label }: { value: string; label?: string }) {
  const recordUrl = useTrimRecordUrl();
  const href = trimHref(value, recordUrl);
  const text = label ?? value;
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={value}
      className="text-blue-600 dark:text-blue-400 hover:underline break-all"
    >
      {text} ↗
    </a>
  ) : (
    <span className="font-mono break-all" title="TRIM record">
      {text}
    </span>
  );
}
