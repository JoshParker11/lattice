// Real-world sources (videos, podcasts, articles) ingested by tools/ingest. Each one becomes a
// dungeon island off the coast; see docs/INGESTION.md.

import CHRONICLE from './sources/vidya-telugu-history.js';

export * from './grading.js';
export const SOURCES = [CHRONICLE];
export const getSource = (id) => SOURCES.find((s) => s.id === id);
