import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import multer from "multer";

// Thrown by the upload filters: the message is written for the user.
export class UploadRejectedError extends Error {}

const BAD_VALUE = "Something in the form isn't valid. Check the dates and that the amounts aren't too large, then try again.";

// The status and message for an error, or null when it's unexpected (those
// are logged and reported generically, never echoed to the client).
export function describeError(err: unknown): { status: number; message: string } | null {
  if (err instanceof UploadRejectedError) return { status: 400, message: err.message };
  if (err instanceof multer.MulterError) {
    return {
      status: err.code === "LIMIT_FILE_SIZE" ? 413 : 400,
      message: err.code === "LIMIT_FILE_SIZE" ? "That file is too large (the limit is 20 MB)." : err.message,
    };
  }
  if (err instanceof Prisma.PrismaClientValidationError) return { status: 400, message: BAD_VALUE };
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2000": // value too long for its column
      case "P2020": // number out of range
      case "P2033":
        return { status: 400, message: BAD_VALUE };
      case "P2002":
        return { status: 409, message: "That already exists." };
      case "P2003":
        return { status: 400, message: "Something this refers to no longer exists. Refresh and try again." };
      case "P2025": // e.g. someone else deleted it a moment ago
        return { status: 404, message: "That no longer exists. Refresh to see the latest." };
    }
  }
  // Postgres "numeric field overflow" / "out of range" / a NUL character,
  // which Prisma passes on without a code.
  if (
    err instanceof Prisma.PrismaClientUnknownRequestError &&
    /22003|22008|22021|numeric field overflow|out of range|Unable to fit integer|invalid byte sequence/.test(err.message)
  ) {
    return { status: 400, message: BAD_VALUE };
  }
  // body-parser and friends: malformed JSON (400), body too large (413).
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 413) return { status: 413, message: "That's too much to save at once." };
  if (typeof status === "number" && status >= 400 && status < 500) {
    return { status, message: "The request wasn't understood. Refresh and try again." };
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const known = describeError(err);
  // The user gets a plain message, but keep the detail: it can also mean a
  // mistake in a query here.
  if (err instanceof Prisma.PrismaClientValidationError) {
    console.warn(`${req.method} ${req.path} refused:`, err.message.split("\n").pop());
  }
  if (known) return res.status(known.status).json({ error: known.message });
  console.error(`${req.method} ${req.path} failed:`, err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
};
