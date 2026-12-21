import { Link } from "react-router-dom";
import AppLayout from "../components/AppLayout";

export default function NotFoundPage() {
  return (
    <AppLayout title="Page not found">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        There's nothing at this address. The link may be old or mistyped.
      </p>
      <Link to="/" className="text-blue-600 dark:text-blue-400 hover:underline text-sm mt-4 inline-block">
        ← Back to dashboard
      </Link>
    </AppLayout>
  );
}
