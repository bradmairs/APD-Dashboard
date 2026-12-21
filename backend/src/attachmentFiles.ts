import fs from "fs";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { attachmentFilePath } from "./upload";

// Deletes a record whose attachments go with it (an RFI, a meeting, a task).
// The Attachment rows cascade in the database; their files on disk don't, so
// they're removed here, and only once the record itself is really gone.
export async function deleteWithFiles(attachments: Prisma.AttachmentWhereInput, deleteRecord: () => Promise<unknown>) {
  const files = await prisma.attachment.findMany({
    where: attachments,
    select: { projectId: true, storedFilename: true },
  });
  await deleteRecord();
  for (const f of files) fs.unlink(attachmentFilePath(f.projectId, f.storedFilename), () => {});
}
