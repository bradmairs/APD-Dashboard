# Archived: AI meeting minutes

**Generate from Transcript (AI)** and **AI: Suggest Actions from Notes**
were retired in version 5.9.0, because GVW's build has no local AI model.
Minutes documents are now read without AI (`backend/src/minutesReader.ts`).
The last release that shipped these is 5.8.0 (tag `v5.8.0`), which has the
whole feature working, including the form and API calls.

What they did: turned a pasted transcript, a document or a photo of notes
into a draft (title, type, attendees, summary, notes, actions) using a
locally hosted Ollama model, and suggested actions from a meeting's notes.

| Archived file | Original location |
| --- | --- |
| `backend/ollama.ts` | `backend/src/ollama.ts` |
| `backend/transcriptExtraction.ts` | `backend/src/transcriptExtraction.ts` (needs `pdf-parse`) |
| `backend/meetingMinutes.ts` | `backend/src/routes/meetingMinutes.ts` as at 5.8.0, with the AI routes |
| `frontend/SuggestedActionList.tsx` | `frontend/src/components/SuggestedActionList.tsx` |
| `frontend/meetingActionRouting.ts` | `frontend/src/meetingActionRouting.ts` |

Settings: `OLLAMA_BASE_URL`, `OLLAMA_CHAT_MODEL`, `OLLAMA_VISION_MODEL`.
