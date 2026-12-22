import { lazy, Suspense, useState } from "react";
import FormattedText from "./FormattedText";
import { ShowMoreButton, useShowMore } from "./CollapsibleSection";
import { SiteVisit, SiteVisitInput, SiteVisitPhoto } from "../types";
import { formatDateTime } from "../format";
import SiteVisitFormModal from "./SiteVisitFormModal";
import SiteVisitPhotoGrid from "./SiteVisitPhotoGrid";
// The map library is large, so it loads only when a map is shown.
const SitePhotosMap = lazy(() => import("./SitePhotosMap"));
import SitePhotosGallery from "./SitePhotosGallery";
import { useConfirm } from "../confirm/ConfirmContext";
import AutoExportCsvButton from "./AutoExportCsvButton";
import EmptyState from "./EmptyState";
import { Icon } from "./icons";

interface Props {
  siteVisits: SiteVisit[];
  photosByVisit: Record<string, SiteVisitPhoto[]>;
  allPhotos: SiteVisitPhoto[];
  onCreate: (data: Partial<SiteVisitInput>) => Promise<SiteVisit | null>;
  onUpdate: (siteVisit: SiteVisit, data: Partial<SiteVisitInput>) => Promise<void>;
  onDelete: (siteVisit: SiteVisit) => Promise<void>;
  onUploadPhotos: (siteVisit: SiteVisit, files: File[]) => Promise<void>;
  onDeletePhoto: (photo: SiteVisitPhoto) => Promise<void>;
  onSyncPhotoToArchive: (photoId: string) => Promise<void>;
}

export default function SiteVisitsPanel({
  siteVisits,
  photosByVisit,
  allPhotos,
  onCreate,
  onUpdate,
  onDelete,
  onUploadPhotos,
  onDeletePhoto,
  onSyncPhotoToArchive,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SiteVisit | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [photosView, setPhotosView] = useState<"map" | "gallery">("gallery");
  const [uploadError, setUploadError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setShowModal(true);
  }

  function openEdit(siteVisit: SiteVisit) {
    setEditing(siteVisit);
    setShowModal(true);
  }

  async function handleSave(data: Partial<SiteVisitInput>, photos: File[]) {
    let saved = editing;
    if (editing) {
      await onUpdate(editing, data);
    } else {
      saved = await onCreate(data);
    }
    setShowModal(false);
    setEditing(null);
    setUploadError(null);
    // The visit itself is saved by now, so a failed photo upload is reported
    // here rather than in the form (re-saving the form would duplicate it).
    if (saved && photos.length > 0) {
      try {
        await onUploadPhotos(saved, photos);
      } catch (err) {
        setUploadError(
          `The visit was saved, but its photos couldn't be uploaded: ${
            err instanceof Error ? err.message : "unknown error"
          }. Open the visit to add them again.`
        );
      }
    }
  }

  const confirm = useConfirm();

  async function handleDelete(siteVisit: SiteVisit) {
    if (
      !await confirm(`Delete the site visit at "${siteVisit.location}"? It stays in the recycle bin for 30 days.`)
    )
      return;
    await onDelete(siteVisit);
  }

  const shown = useShowMore(siteVisits);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Site Visits
        </h2>
        <div className="flex items-center gap-2">
          <AutoExportCsvButton filename="site-visits" rows={siteVisits} />
          <button data-edit
            onClick={openCreate}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            + Log Visit
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="mb-3 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
          {uploadError}
        </div>
      )}

      {allPhotos.length > 0 && (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Site Photos
            </div>
            <div className="inline-flex rounded border border-slate-300 dark:border-slate-600 overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setPhotosView("gallery")}
                className={`px-2.5 py-1 ${
                  photosView === "gallery"
                    ? "bg-blue-600 text-white"
                    : "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-600"
                }`}
              >
                Gallery
              </button>
              <button
                type="button"
                onClick={() => setPhotosView("map")}
                className={`px-2.5 py-1 border-l border-slate-300 dark:border-slate-600 ${
                  photosView === "map"
                    ? "bg-blue-600 text-white"
                    : "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-600"
                }`}
              >
                Map
              </button>
            </div>
          </div>
          {photosView === "gallery" ? (
            <SitePhotosGallery photos={allPhotos} onDelete={onDeletePhoto} />
          ) : (
            <Suspense fallback={<div className="h-64 rounded bg-slate-100 dark:bg-slate-700/50 animate-pulse" />}>
              <SitePhotosMap photos={allPhotos} />
            </Suspense>
          )}
        </div>
      )}

      {siteVisits.length === 0 ? (
        <EmptyState icon="camera" text="No site visits logged yet." addLabel="Log Visit" onAdd={openCreate} />
      ) : (
        <>
          <div className="space-y-3">
            {shown.visible.map((siteVisit) => {
              const isExpanded = expandedId === siteVisit.id;
              const photos = photosByVisit[siteVisit.id] ?? [];
              return (
                <div
                  key={siteVisit.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : siteVisit.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {formatDateTime(siteVisit.visitDate)}
                      </div>
                      <div className="text-sm text-slate-700 dark:text-slate-300 mt-0.5">
                        {siteVisit.location}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Visited by {siteVisit.visitedByName}
                        {photos.length > 0 &&
                          ` · ${photos.length} photo${photos.length === 1 ? "" : "s"}`}
                      </div>
                    </button>
                    <div className="flex items-center gap-3 shrink-0 pt-0.5">
                      <button
                        onClick={() => openEdit(siteVisit)}
                        className="icon-btn"
                        title="Edit"
                        aria-label="Edit"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(siteVisit)}
                        className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 space-y-3 text-sm border-t border-slate-100 dark:border-slate-700 pt-3">
                      {siteVisit.notes && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Site Visit Purpose
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={siteVisit.notes} />
                        </div>
                      )}
                      {siteVisit.discussionNotes && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Site Visit Notes
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={siteVisit.discussionNotes} />
                        </div>
                      )}
                      {siteVisit.outcomesAndActions && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Site Visit Outcomes and Actions
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={siteVisit.outcomesAndActions} />
                        </div>
                      )}
                      <SiteVisitPhotoGrid
                        photos={photos}
                        onUpload={(files) => onUploadPhotos(siteVisit, files)}
                        onDelete={onDeletePhoto}
                        onSyncToArchive={onSyncPhotoToArchive}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <ShowMoreButton state={shown} noun="visits" />
        </>
      )}

      {showModal && (
        <SiteVisitFormModal
          siteVisit={editing}
          existingPhotoCount={editing ? (photosByVisit[editing.id] ?? []).length : 0}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
