// Real-world sources (videos, podcasts, articles) ingested by tools/ingest. Each one becomes a
// dungeon island off the coast; see docs/INGESTION.md.


export * from './grading.js';
// Source modules are personal/third-party content and live outside the public repo; dungeons
// are not wired up in the vertical slice, so none are bundled.
export const SOURCES = [];
export const getSource = (id) => SOURCES.find((s) => s.id === id);
