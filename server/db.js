import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

export const dataDir = process.env.DATA_DIR || path.join(rootDir, 'data');
export const uploadDir = process.env.UPLOAD_DIR || path.join(dataDir, 'uploads');
export const dbFile = process.env.DB_FILE || path.join(dataDir, 'hq-reader.sqlite');

for (const directory of [dataDir, uploadDir]) {
  if (!existsSync(directory)) {
    mkdirSync(directory, { recursive: true });
  }
}

export const db = new DatabaseSync(dbFile);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS chapters (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    issue TEXT DEFAULT '',
    description TEXT DEFAULT '',
    english_file TEXT NOT NULL,
    portuguese_file TEXT NOT NULL,
    english_original_name TEXT DEFAULT '',
    portuguese_original_name TEXT DEFAULT '',
    page_count INTEGER,
    current_page INTEGER NOT NULL DEFAULT 1,
    english_page INTEGER NOT NULL DEFAULT 1,
    portuguese_page INTEGER NOT NULL DEFAULT 1,
    english_page_count INTEGER,
    portuguese_page_count INTEGER,
    current_language TEXT NOT NULL DEFAULT 'en',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_opened_at TEXT
  );

  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    page INTEGER NOT NULL,
    language TEXT NOT NULL,
    phrase TEXT NOT NULL,
    translation TEXT DEFAULT '',
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vocabulary (
    id TEXT PRIMARY KEY,
    chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    page INTEGER NOT NULL,
    term TEXT NOT NULL,
    meaning TEXT DEFAULT '',
    example TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

ensureColumn('chapters', 'english_page', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('chapters', 'portuguese_page', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('chapters', 'english_page_count', 'INTEGER');
ensureColumn('chapters', 'portuguese_page_count', 'INTEGER');

const chapterListStatement = db.prepare(`
  SELECT
    c.*,
    (SELECT COUNT(*) FROM notes n WHERE n.chapter_id = c.id) AS notes_count,
    (SELECT COUNT(*) FROM vocabulary v WHERE v.chapter_id = c.id) AS vocabulary_count
  FROM chapters c
  ORDER BY COALESCE(c.last_opened_at, c.updated_at) DESC
`);

const chapterByIdStatement = db.prepare(`
  SELECT
    c.*,
    (SELECT COUNT(*) FROM notes n WHERE n.chapter_id = c.id) AS notes_count,
    (SELECT COUNT(*) FROM vocabulary v WHERE v.chapter_id = c.id) AS vocabulary_count
  FROM chapters c
  WHERE c.id = ?
`);

export function now() {
  return new Date().toISOString();
}

export function toChapter(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    title: row.title,
    issue: row.issue || '',
    description: row.description || '',
    pageCount: row.page_count || null,
    currentPage: row.current_page,
    currentLanguage: row.current_language,
    pages: {
      en: row.english_page || row.current_page || 1,
      pt: row.portuguese_page || row.current_page || 1
    },
    pageCounts: {
      en: row.english_page_count || null,
      pt: row.portuguese_page_count || null
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastOpenedAt: row.last_opened_at,
    originalNames: {
      en: row.english_original_name || '',
      pt: row.portuguese_original_name || ''
    },
    files: {
      en: {
        url: `/api/chapters/${row.id}/file/en`,
        pagesUrl: `/api/chapters/${row.id}/pages/en`,
        pageUrlBase: `/api/chapters/${row.id}/pages/en`,
        type: getFileType(row.english_original_name || row.english_file),
        originalName: row.english_original_name || ''
      },
      pt: {
        url: `/api/chapters/${row.id}/file/pt`,
        pagesUrl: `/api/chapters/${row.id}/pages/pt`,
        pageUrlBase: `/api/chapters/${row.id}/pages/pt`,
        type: getFileType(row.portuguese_original_name || row.portuguese_file),
        originalName: row.portuguese_original_name || ''
      }
    },
    pdfs: {
      en: `/api/chapters/${row.id}/pdf/en`,
      pt: `/api/chapters/${row.id}/pdf/pt`
    },
    counts: {
      notes: row.notes_count || 0,
      vocabulary: row.vocabulary_count || 0
    }
  };
}

function getFileType(fileName = '') {
  const extension = path.extname(fileName).toLowerCase();
  if (extension === '.cbz' || extension === '.cbr') {
    return extension.slice(1);
  }
  return 'pdf';
}

export function listChapters() {
  return chapterListStatement.all().map(toChapter);
}

export function getChapter(id) {
  return toChapter(chapterByIdStatement.get(id));
}

export function getChapterRow(id) {
  return db.prepare('SELECT * FROM chapters WHERE id = ?').get(id);
}

export function normalizeLanguage(language, fallback = 'en') {
  return language === 'pt' || language === 'en' ? language : fallback;
}

export function normalizeStatus(status, fallback = 'new') {
  return ['new', 'review', 'known'].includes(status) ? status : fallback;
}

export function clampPage(page, fallback = 1) {
  const parsed = Number(page);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(1, Math.floor(parsed));
}

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  const exists = columns.some((item) => item.name === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    db.exec(`UPDATE ${table} SET ${column} = current_page WHERE ${column} IS NULL OR ${column} < 1`);
  }
}
