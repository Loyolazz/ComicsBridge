import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import JSZip from 'jszip';
import multer from 'multer';
import {
  clampPage,
  db,
  getChapter,
  getChapterRow,
  listChapters,
  normalizeLanguage,
  normalizeStatus,
  now,
  toChapter,
  uploadDir
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const port = Number(process.env.PORT || 3333);
const host = process.env.HOST || '127.0.0.1';

const app = express();
const archiveCache = new Map();
const archiveExtensions = new Set(['.cbz', '.cbr']);
const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif']);
const pageSorter = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

app.use((request, response, next) => {
  response.setHeader('Access-Control-Allow-Origin', request.headers.origin || '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (request.method === 'OPTIONS') {
    response.status(204).end();
    return;
  }

  next();
});

app.use(express.json({ limit: '1mb' }));

const storage = multer.diskStorage({
  destination: (_request, _file, callback) => {
    const tempDir = path.join(uploadDir, '_tmp');
    mkdirSync(tempDir, { recursive: true });
    callback(null, tempDir);
  },
  filename: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase() || '.cbz';
    callback(null, `${crypto.randomUUID()}${extension}`);
  }
});

const upload = multer({
  storage,
  limits: {
    files: 2,
    fileSize: 250 * 1024 * 1024
  },
  fileFilter: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const accepted = ['.cbz', '.cbr', '.pdf'].includes(extension);
    callback(accepted ? null : new Error('Envie arquivos CBZ, CBR ou PDF.'), accepted);
  }
});

function getUploadedFiles(files = []) {
  if (Array.isArray(files)) {
    return files;
  }

  return Object.values(files).flat();
}

function removeUploadedFiles(files = []) {
  for (const file of getUploadedFiles(files)) {
    const target = file.path || path.join(uploadDir, file.filename);
    if (existsSync(target)) {
      unlinkSync(target);
    }
  }
}

function pickUploadedBook(files, language) {
  const uploadedFiles = getUploadedFiles(files);
  const candidates =
    language === 'en'
      ? ['englishfile', 'englishpdf', 'english', 'ingles', 'en']
      : ['portuguesefile', 'portuguesepdf', 'portuguese', 'portugues', 'pt'];

  return (
    uploadedFiles.find((file) => candidates.includes(String(file.fieldname || '').toLowerCase())) ||
    uploadedFiles.find((file) => {
      const fieldName = String(file.fieldname || '').toLowerCase();
      return language === 'en' ? fieldName.includes('eng') || fieldName.includes('ing') : fieldName.includes('port') || fieldName.includes('pt');
    }) ||
    null
  );
}

function safePathSegment(value, fallback) {
  return String(value || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || fallback;
}

function hasFolderPath(fileName = '') {
  return /[/\\]/.test(fileName);
}

function createChapterFolder(title, id) {
  const base = safePathSegment(title, 'capitulo');
  const preferred = path.join(uploadDir, base);
  if (!existsSync(preferred)) {
    return base;
  }
  return `${base}-${id.slice(0, 8)}`;
}

function getBookRelativePath(chapterFolder, language, originalName) {
  const extension = path.extname(originalName).toLowerCase() || '.cbz';
  const safeBase = safePathSegment(path.basename(originalName, extension), language === 'en' ? 'ingles' : 'portugues');
  const languageFolder = language === 'en' ? 'EN' : 'PT';
  return path.join(chapterFolder, languageFolder, `${safeBase}${extension}`);
}

function moveUploadedBook(file, chapterFolder, language) {
  const relativePath = getBookRelativePath(chapterFolder, language, file.originalname);
  const absolutePath = path.join(uploadDir, relativePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  renameSync(file.path, absolutePath);
  file.path = absolutePath;
  return relativePath;
}

function getChapterUploadFolder(chapter) {
  const fileName = chapter.english_file || chapter.portuguese_file || '';
  if (!hasFolderPath(fileName)) {
    return null;
  }
  return fileName.split(/[/\\]/)[0];
}

function migrateLegacyUploads() {
  const rows = db.prepare('SELECT * FROM chapters').all();
  const update = db.prepare('UPDATE chapters SET english_file = ?, portuguese_file = ?, updated_at = ? WHERE id = ?');

  for (const row of rows) {
    if (hasFolderPath(row.english_file) || hasFolderPath(row.portuguese_file)) {
      continue;
    }

    const englishPath = path.join(uploadDir, row.english_file);
    const portuguesePath = path.join(uploadDir, row.portuguese_file);
    if (!existsSync(englishPath) || !existsSync(portuguesePath)) {
      continue;
    }

    const chapterFolder = createChapterFolder(row.title, row.id);
    const englishRelativePath = getBookRelativePath(chapterFolder, 'en', row.english_original_name || row.english_file);
    const portugueseRelativePath = getBookRelativePath(chapterFolder, 'pt', row.portuguese_original_name || row.portuguese_file);
    const nextEnglishPath = path.join(uploadDir, englishRelativePath);
    const nextPortuguesePath = path.join(uploadDir, portugueseRelativePath);

    mkdirSync(path.dirname(nextEnglishPath), { recursive: true });
    mkdirSync(path.dirname(nextPortuguesePath), { recursive: true });
    renameSync(englishPath, nextEnglishPath);
    renameSync(portuguesePath, nextPortuguesePath);
    update.run(englishRelativePath, portugueseRelativePath, now(), row.id);
  }
}

function getStoredBookPath(chapter, language) {
  const fileName = language === 'pt' ? chapter.portuguese_file : chapter.english_file;
  return path.join(uploadDir, fileName);
}

function getContentType(fileName) {
  const extension = path.extname(fileName).toLowerCase();
  if (extension === '.pdf') {
    return 'application/pdf';
  }
  if (extension === '.cbz') {
    return 'application/vnd.comicbook+zip';
  }
  if (extension === '.cbr') {
    return 'application/vnd.comicbook-rar';
  }
  return 'application/octet-stream';
}

function getImageContentType(fileName) {
  const extension = path.extname(fileName).toLowerCase();
  if (extension === '.jpg' || extension === '.jpeg') {
    return 'image/jpeg';
  }
  if (extension === '.png') {
    return 'image/png';
  }
  if (extension === '.webp') {
    return 'image/webp';
  }
  if (extension === '.gif') {
    return 'image/gif';
  }
  if (extension === '.bmp') {
    return 'image/bmp';
  }
  if (extension === '.avif') {
    return 'image/avif';
  }
  return 'application/octet-stream';
}

function requireChapter(request, response) {
  const chapter = getChapterRow(request.params.id);
  if (!chapter) {
    response.status(404).json({ error: 'Capítulo não encontrado.' });
    return null;
  }
  return chapter;
}

function sendChapterFile(request, response) {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const language = normalizeLanguage(request.params.language);
  const target = getStoredBookPath(chapter, language);

  if (!existsSync(target)) {
    response.status(404).json({ error: 'Arquivo da HQ não encontrado.' });
    return;
  }

  const storedName = language === 'pt' ? chapter.portuguese_file : chapter.english_file;
  const originalName = language === 'pt' ? chapter.portuguese_original_name : chapter.english_original_name;
  response.setHeader('Content-Type', getContentType(originalName || storedName));
  response.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(originalName || storedName || `${chapter.title}.cbz`)}"`);
  response.sendFile(target);
}

function runBinary(command, args, maxOutputBytes = 80 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    let outputSize = 0;

    child.stdout.on('data', (chunk) => {
      outputSize += chunk.length;
      if (outputSize > maxOutputBytes) {
        child.kill('SIGTERM');
        reject(new Error('Arquivo extraído é grande demais.'));
        return;
      }
      stdout.push(chunk);
    });

    child.stderr.on('data', (chunk) => stderr.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve(Buffer.concat(stdout));
        return;
      }

      reject(new Error(Buffer.concat(stderr).toString('utf8') || `${command} saiu com código ${code}.`));
    });
  });
}

async function listCbrPages(target) {
  const output = await runBinary('bsdtar', ['-tf', target], 8 * 1024 * 1024);
  return output
    .toString('utf8')
    .split(/\r?\n/)
    .filter((name) => name && imageExtensions.has(path.extname(name).toLowerCase()))
    .sort((a, b) => pageSorter.compare(a, b))
    .map((name) => ({ name }));
}

function extractCbrPage(target, entryName) {
  return runBinary('bsdtar', ['-xOf', target, entryName]);
}

async function getComicArchive(chapter, language) {
  const target = getStoredBookPath(chapter, language);
  const extension = path.extname(target).toLowerCase();
  const stat = statSync(target);
  const cachePrefix = `${target}:`;
  const cacheKey = `${cachePrefix}${stat.size}:${stat.mtimeMs}`;
  const cached = archiveCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  for (const key of archiveCache.keys()) {
    if (key.startsWith(cachePrefix)) {
      archiveCache.delete(key);
    }
  }

  let archive;

  if (extension === '.cbz') {
    const zip = await JSZip.loadAsync(readFileSync(target));
    const pages = Object.values(zip.files)
      .filter((entry) => !entry.dir && imageExtensions.has(path.extname(entry.name).toLowerCase()))
      .sort((a, b) => pageSorter.compare(a.name, b.name))
      .map((entry) => ({ name: entry.name, entry }));
    archive = { extension, pages, target, zip };
  } else if (extension === '.cbr') {
    archive = { extension, pages: await listCbrPages(target), target };
  } else {
    throw new Error('Formato não suportado.');
  }

  archiveCache.set(cacheKey, archive);
  return archive;
}

async function sendComicPageList(request, response) {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const language = normalizeLanguage(request.params.language);
  const target = getStoredBookPath(chapter, language);

  if (!archiveExtensions.has(path.extname(target).toLowerCase())) {
    response.status(400).json({ error: 'Este arquivo não é CBZ/CBR.' });
    return;
  }

  try {
    const archive = await getComicArchive(chapter, language);
    response.json({
      pageCount: archive.pages.length,
      pages: archive.pages.map((entry, index) => ({
        page: index + 1,
        name: entry.name
      }))
    });
  } catch {
    response.status(400).json({ error: 'Não consegui abrir este arquivo da HQ.' });
  }
}

async function sendComicPageImage(request, response) {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const language = normalizeLanguage(request.params.language);
  const target = getStoredBookPath(chapter, language);

  if (!archiveExtensions.has(path.extname(target).toLowerCase())) {
    response.status(400).json({ error: 'Este arquivo não é CBZ/CBR.' });
    return;
  }

  try {
    const archive = await getComicArchive(chapter, language);
    const pageNumber = clampPage(request.params.page);
    const entry = archive.pages[pageNumber - 1];

    if (!entry) {
      response.status(404).json({ error: 'Página não encontrada.' });
      return;
    }

    const buffer =
      archive.extension === '.cbz' ? await entry.entry.async('nodebuffer') : await extractCbrPage(archive.target, entry.name);
    response.setHeader('Content-Type', getImageContentType(entry.name));
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.send(buffer);
  } catch {
    response.status(400).json({ error: 'Não consegui abrir esta página da HQ.' });
  }
}

migrateLegacyUploads();

app.get('/api/health', (_request, response) => {
  response.json({ ok: true, time: now() });
});

app.get('/api/chapters', (_request, response) => {
  response.json({ chapters: listChapters() });
});

app.post(
  '/api/chapters',
  upload.any(),
  (request, response) => {
    const uploadedFiles = getUploadedFiles(request.files);

    const englishFile = pickUploadedBook(uploadedFiles, 'en') || uploadedFiles[0];
    const portugueseFile = pickUploadedBook(uploadedFiles, 'pt') || uploadedFiles.find((file) => file !== englishFile);
    const title = String(request.body.title || '').trim();

    if (!title || !englishFile || !portugueseFile) {
      removeUploadedFiles(request.files);
      response.status(400).json({ error: 'Informe título e os dois arquivos da HQ.' });
      return;
    }

    const id = crypto.randomUUID();
    const timestamp = now();
    const chapterFolder = createChapterFolder(title, id);
    let englishStoredFile;
    let portugueseStoredFile;

    try {
      englishStoredFile = moveUploadedBook(englishFile, chapterFolder, 'en');
      portugueseStoredFile = moveUploadedBook(portugueseFile, chapterFolder, 'pt');
    } catch {
      removeUploadedFiles(request.files);
      rmSync(path.join(uploadDir, chapterFolder), { recursive: true, force: true });
      response.status(500).json({ error: 'Não consegui organizar os arquivos enviados.' });
      return;
    }

    db.prepare(`
      INSERT INTO chapters (
        id,
        title,
        issue,
        description,
        english_file,
        portuguese_file,
        english_original_name,
        portuguese_original_name,
        created_at,
        updated_at,
        last_opened_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      String(request.body.issue || '').trim(),
      String(request.body.description || '').trim(),
      englishStoredFile,
      portugueseStoredFile,
      englishFile.originalname,
      portugueseFile.originalname,
      timestamp,
      timestamp,
      timestamp
    );

    response.status(201).json({ chapter: getChapter(id) });
  }
);

app.get('/api/chapters/:id', (request, response) => {
  const chapter = getChapter(request.params.id);
  if (!chapter) {
    response.status(404).json({ error: 'Capítulo não encontrado.' });
    return;
  }
  response.json({ chapter });
});

app.patch('/api/chapters/:id/progress', (request, response) => {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const nextPage = clampPage(request.body.page, chapter.current_page);
  const nextLanguage = normalizeLanguage(request.body.language, chapter.current_language);
  const nextEnglishPage = clampPage(request.body.pages?.en, chapter.english_page || chapter.current_page);
  const nextPortuguesePage = clampPage(request.body.pages?.pt, chapter.portuguese_page || chapter.current_page);
  const nextEnglishPageCount = request.body.pageCounts?.en
    ? clampPage(request.body.pageCounts.en, chapter.english_page_count || 1)
    : chapter.english_page_count;
  const nextPortuguesePageCount = request.body.pageCounts?.pt
    ? clampPage(request.body.pageCounts.pt, chapter.portuguese_page_count || 1)
    : chapter.portuguese_page_count;
  const pageCount = request.body.pageCount ? clampPage(request.body.pageCount, chapter.page_count || 1) : chapter.page_count;
  const timestamp = now();

  db.prepare(`
    UPDATE chapters
    SET current_page = ?,
        english_page = ?,
        portuguese_page = ?,
        english_page_count = ?,
        portuguese_page_count = ?,
        current_language = ?,
        page_count = ?,
        updated_at = ?,
        last_opened_at = ?
    WHERE id = ?
  `).run(
    nextPage,
    nextEnglishPage,
    nextPortuguesePage,
    nextEnglishPageCount,
    nextPortuguesePageCount,
    nextLanguage,
    pageCount,
    timestamp,
    timestamp,
    chapter.id
  );

  response.json({ chapter: getChapter(chapter.id) });
});

app.delete('/api/chapters/:id', (request, response) => {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  db.prepare('DELETE FROM chapters WHERE id = ?').run(chapter.id);
  const chapterFolder = getChapterUploadFolder(chapter);

  for (const language of ['en', 'pt']) {
    const target = getStoredBookPath(chapter, language);
    if (existsSync(target)) {
      unlinkSync(target);
    }
  }

  if (chapterFolder) {
    rmSync(path.join(uploadDir, chapterFolder), { recursive: true, force: true });
  }

  response.status(204).end();
});

app.get('/api/chapters/:id/file/:language', sendChapterFile);
app.get('/api/chapters/:id/pdf/:language', sendChapterFile);
app.get('/api/chapters/:id/pages/:language', sendComicPageList);
app.get('/api/chapters/:id/pages/:language/:page', sendComicPageImage);

app.get('/api/chapters/:id/notes', (request, response) => {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const page = request.query.page ? clampPage(request.query.page) : null;
  const rows = page
    ? db
        .prepare('SELECT * FROM notes WHERE chapter_id = ? AND page = ? ORDER BY created_at DESC')
        .all(chapter.id, page)
    : db.prepare('SELECT * FROM notes WHERE chapter_id = ? ORDER BY page ASC, created_at DESC').all(chapter.id);

  response.json({ notes: rows.map(toNote) });
});

app.post('/api/chapters/:id/notes', (request, response) => {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const phrase = String(request.body.phrase || '').trim();
  if (!phrase) {
    response.status(400).json({ error: 'Informe a frase.' });
    return;
  }

  const id = crypto.randomUUID();
  const timestamp = now();

  db.prepare(`
    INSERT INTO notes (id, chapter_id, page, language, phrase, translation, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    chapter.id,
    clampPage(request.body.page, chapter.current_page),
    normalizeLanguage(request.body.language, chapter.current_language),
    phrase,
    String(request.body.translation || '').trim(),
    String(request.body.note || '').trim(),
    timestamp,
    timestamp
  );

  response.status(201).json({ note: toNote(db.prepare('SELECT * FROM notes WHERE id = ?').get(id)) });
});

app.delete('/api/notes/:id', (request, response) => {
  db.prepare('DELETE FROM notes WHERE id = ?').run(request.params.id);
  response.status(204).end();
});

app.get('/api/chapters/:id/vocabulary', (request, response) => {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const page = request.query.page ? clampPage(request.query.page) : null;
  const rows = page
    ? db
        .prepare('SELECT * FROM vocabulary WHERE chapter_id = ? AND page = ? ORDER BY created_at DESC')
        .all(chapter.id, page)
    : db.prepare('SELECT * FROM vocabulary WHERE chapter_id = ? ORDER BY status ASC, page ASC, created_at DESC').all(chapter.id);

  response.json({ vocabulary: rows.map(toVocabulary) });
});

app.post('/api/chapters/:id/vocabulary', (request, response) => {
  const chapter = requireChapter(request, response);
  if (!chapter) {
    return;
  }

  const term = String(request.body.term || '').trim();
  if (!term) {
    response.status(400).json({ error: 'Informe a palavra ou expressão.' });
    return;
  }

  const id = crypto.randomUUID();
  const timestamp = now();

  db.prepare(`
    INSERT INTO vocabulary (id, chapter_id, page, term, meaning, example, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    chapter.id,
    clampPage(request.body.page, chapter.current_page),
    term,
    String(request.body.meaning || '').trim(),
    String(request.body.example || '').trim(),
    normalizeStatus(request.body.status),
    timestamp,
    timestamp
  );

  response.status(201).json({ item: toVocabulary(db.prepare('SELECT * FROM vocabulary WHERE id = ?').get(id)) });
});

app.patch('/api/vocabulary/:id', (request, response) => {
  const existing = db.prepare('SELECT * FROM vocabulary WHERE id = ?').get(request.params.id);
  if (!existing) {
    response.status(404).json({ error: 'Item não encontrado.' });
    return;
  }

  db.prepare(`
    UPDATE vocabulary
    SET status = ?,
        updated_at = ?
    WHERE id = ?
  `).run(normalizeStatus(request.body.status, existing.status), now(), existing.id);

  response.json({ item: toVocabulary(db.prepare('SELECT * FROM vocabulary WHERE id = ?').get(existing.id)) });
});

app.delete('/api/vocabulary/:id', (request, response) => {
  db.prepare('DELETE FROM vocabulary WHERE id = ?').run(request.params.id);
  response.status(204).end();
});

if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((request, response, next) => {
    if (request.method === 'GET' && !request.path.startsWith('/api/')) {
      response.sendFile(path.join(distDir, 'index.html'));
      return;
    }
    next();
  });
}

app.use((error, _request, response, _next) => {
  const message = error instanceof multer.MulterError ? error.message : error.message || 'Erro interno.';
  console.error('[server] request error', message);
  const status =
    error instanceof multer.MulterError || message.includes('CBZ') || message.includes('CBR') || message.includes('PDF')
      ? 400
      : 500;

  if (status === 500) {
    console.error(error);
  }

  response.status(status).json({ error: message });
});

const server = app.listen(port, host, () => {
  console.log(`Servidor pronto em http://${host}:${port}`);
});

server.on('error', (error) => {
  console.error('[server] listen error', error);
});

function toNote(row) {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    page: row.page,
    language: row.language,
    phrase: row.phrase,
    translation: row.translation || '',
    note: row.note || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function toVocabulary(row) {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    page: row.page,
    term: row.term,
    meaning: row.meaning || '',
    example: row.example || '',
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
