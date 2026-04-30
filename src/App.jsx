import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ExternalLink,
  Languages,
  Library,
  Loader2,
  Maximize2,
  Minus,
  NotebookTabs,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { api, apiUrl } from './api.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

const languageLabels = {
  en: 'Inglês',
  pt: 'Português'
};

const statusOptions = [
  { value: 'new', label: 'Novo' },
  { value: 'review', label: 'Revisar' },
  { value: 'known', label: 'Dominei' }
];

const quickDictionary = [
  { en: 'actually', pt: 'na verdade', note: 'Falso cognato comum.' },
  { en: 'eventually', pt: 'finalmente / com o tempo', note: 'Não é "eventualmente".' },
  { en: 'pretend', pt: 'fingir', note: 'Não é "pretender".' },
  { en: 'meanwhile', pt: 'enquanto isso', note: 'Muito comum em narração.' },
  { en: 'though', pt: 'embora / mas', note: 'Pode aparecer no fim da frase.' },
  { en: 'yet', pt: 'ainda / mesmo assim', note: 'Depende do contexto.' },
  { en: 'still', pt: 'ainda / mesmo assim', note: 'Marca continuidade ou contraste.' },
  { en: 'just', pt: 'só / apenas / acabar de', note: 'Palavra curta com muitos usos.' },
  { en: 'figure out', pt: 'descobrir / entender', note: 'Phrasal verb útil.' },
  { en: 'show up', pt: 'aparecer / chegar', note: 'Phrasal verb comum em diálogos.' },
  { en: 'turn out', pt: 'acabar sendo / revelar-se', note: 'Usado para reviravoltas.' },
  { en: 'hold on', pt: 'espera / aguenta aí', note: 'Expressão de fala.' },
  { en: 'back off', pt: 'afasta / recua', note: 'Muito comum em ação.' },
  { en: 'gonna', pt: 'vou / vai', note: 'Forma informal de "going to".' },
  { en: 'gotta', pt: 'tenho que / tem que', note: 'Forma informal de "got to".' },
  { en: 'wanna', pt: 'quero / quer', note: 'Forma informal de "want to".' },
  { en: 'caption', pt: 'legenda / narração', note: 'Texto narrativo no quadro.' },
  { en: 'speech bubble', pt: 'balão de fala', note: 'Elemento típico de HQ.' },
  { en: 'panel', pt: 'quadro', note: 'Cada cena/retângulo da página.' },
  { en: 'issue', pt: 'edição', note: 'Edição da revista.' }
];

export default function App() {
  const [chapters, setChapters] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadChapters();
  }, []);

  const selectedChapter = useMemo(
    () => chapters.find((chapter) => chapter.id === selectedId) || null,
    [chapters, selectedId]
  );

  async function loadChapters() {
    setLoading(true);
    setError('');
    try {
      const payload = await api.listChapters();
      setChapters(payload.chapters);
      if (!selectedId && payload.chapters[0]) {
        setSelectedId(payload.chapters[0].id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const upsertChapter = useCallback((chapter) => {
    setChapters((current) => {
      const exists = current.some((item) => item.id === chapter.id);
      if (exists) {
        return current.map((item) => (item.id === chapter.id ? chapter : item));
      }
      return [chapter, ...current];
    });
    setSelectedId(chapter.id);
  }, []);

  async function removeChapter(chapterId) {
    const chapter = chapters.find((item) => item.id === chapterId);
    const confirmed = window.confirm(`Remover "${chapter?.title || 'este capítulo'}" da biblioteca?`);
    if (!confirmed) {
      return;
    }

    await api.deleteChapter(chapterId);
    setChapters((current) => current.filter((item) => item.id !== chapterId));
    if (selectedId === chapterId) {
      const next = chapters.find((item) => item.id !== chapterId);
      setSelectedId(next?.id || null);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <UploadPanel onUploaded={upsertChapter} />
        <ChapterLibrary
          chapters={chapters}
          loading={loading}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onRemove={removeChapter}
        />
      </aside>

      <main className="workspace">
        {error ? <Toast tone="danger" onClose={() => setError('')}>{error}</Toast> : null}

        {selectedChapter ? (
          <Reader chapter={selectedChapter} onChapterChange={upsertChapter} />
        ) : (
          <EmptyWorkspace loading={loading} />
        )}
      </main>
    </div>
  );
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <BookOpen size={22} />
      </div>
      <div>
        <h1>ComicsBridge</h1>
        <p>Leitor bilíngue pessoal</p>
      </div>
    </div>
  );
}

function UploadPanel({ onUploaded }) {
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      const formData = new FormData(event.currentTarget);
      const payload = await api.createChapter(formData);
      onUploaded(payload.chapter);
      formRef.current?.reset();
      setIsOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="upload-section">
      <button className="primary-action" type="button" onClick={() => setIsOpen((value) => !value)}>
        {isOpen ? <X size={18} /> : <UploadCloud size={18} />}
        {isOpen ? 'Fechar envio' : 'Adicionar capítulo'}
      </button>

      {isOpen ? (
        <form className="upload-form" ref={formRef} onSubmit={handleSubmit}>
          <label>
            <span>Título</span>
            <input name="title" placeholder="Batman Ano Um" required />
          </label>
          <label>
            <span>Edição / capítulo</span>
            <input name="issue" placeholder="#01" />
          </label>
          <label>
            <span>Notas rápidas</span>
            <textarea name="description" rows="2" placeholder="Arco, editora, ordem de leitura..." />
          </label>
          <label>
            <span>HQ em inglês</span>
            <input
              name="englishFile"
              type="file"
              accept=".cbz,.cbr,.pdf,application/pdf,application/zip,application/vnd.comicbook+zip,application/vnd.comicbook-rar,application/x-cbz,application/x-cbr"
              required
            />
          </label>
          <label>
            <span>HQ em português</span>
            <input
              name="portugueseFile"
              type="file"
              accept=".cbz,.cbr,.pdf,application/pdf,application/zip,application/vnd.comicbook+zip,application/vnd.comicbook-rar,application/x-cbz,application/x-cbr"
              required
            />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <button className="submit-button" type="submit" disabled={submitting}>
            {submitting ? <Loader2 className="spin" size={17} /> : <Plus size={17} />}
            Salvar na biblioteca
          </button>
        </form>
      ) : null}
    </section>
  );
}

function ChapterLibrary({ chapters, loading, selectedId, onSelect, onRemove }) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('recent');

  const stats = useMemo(() => {
    const notes = chapters.reduce((total, chapter) => total + (chapter.counts?.notes || 0), 0);
    const vocabulary = chapters.reduce((total, chapter) => total + (chapter.counts?.vocabulary || 0), 0);
    const progress = chapters.length
      ? Math.round(chapters.reduce((total, chapter) => total + getChapterProgress(chapter), 0) / chapters.length)
      : 0;

    return { notes, progress, vocabulary };
  }, [chapters]);

  const filtered = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return chapters
      .filter((chapter) => {
        const haystack = normalizeSearch(`${chapter.title} ${chapter.issue} ${chapter.description}`);
        return haystack.includes(normalizedQuery);
      })
      .sort((a, b) => sortChapters(a, b, sortBy));
  }, [chapters, query, sortBy]);

  return (
    <section className="library-section">
      <div className="section-title">
        <Library size={18} />
        <h2>Biblioteca</h2>
      </div>

      <div className="library-stats">
        <div>
          <strong>{chapters.length}</strong>
          <span>capítulos</span>
        </div>
        <div>
          <strong>{stats.progress}%</strong>
          <span>média</span>
        </div>
        <div>
          <strong>{stats.vocabulary}</strong>
          <span>termos</span>
        </div>
      </div>

      <div className="library-controls">
        <label className="search-box">
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar capítulo" />
        </label>
        <label className="library-sort">
          <span>Ordenar</span>
          <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
            <option value="recent">Recentes</option>
            <option value="title">Título</option>
            <option value="progress">Progresso</option>
          </select>
        </label>
      </div>

      <div className="chapter-list">
        {loading ? (
          <div className="soft-message">
            <Loader2 className="spin" size={18} />
            Carregando biblioteca
          </div>
        ) : null}

        {!loading && filtered.length === 0 ? (
          <div className="soft-message">Nenhum capítulo encontrado.</div>
        ) : null}

        {filtered.map((chapter) => (
          <article
            className={`chapter-item ${chapter.id === selectedId ? 'is-selected' : ''}`}
            key={chapter.id}
            onClick={() => onSelect(chapter.id)}
          >
            <button className="remove-chapter" type="button" onClick={(event) => {
              event.stopPropagation();
              onRemove(chapter.id);
            }} aria-label={`Remover ${chapter.title}`}>
              <Trash2 size={15} />
            </button>
            <div className="chapter-kicker">{chapter.issue || 'Capítulo'}</div>
            <h3>{chapter.title}</h3>
            {chapter.description ? <p className="chapter-description">{chapter.description}</p> : null}
            <div className="chapter-progress">
              <ProgressLine label="EN" page={chapter.pages?.en || chapter.currentPage} total={chapter.pageCounts?.en} />
              <ProgressLine label="PT" page={chapter.pages?.pt || chapter.currentPage} total={chapter.pageCounts?.pt} />
            </div>
            <div className="chapter-meta">
              <span>{chapter.files?.en?.type?.toUpperCase() || 'EN'}</span>
              <span>{chapter.files?.pt?.type?.toUpperCase() || 'PT'}</span>
              <span>{chapter.counts.notes} notas</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProgressLine({ label, page, total }) {
  const percentage = total ? Math.min(100, Math.round((page / total) * 100)) : 0;

  return (
    <div className="progress-line">
      <span>{label}</span>
      <div className="progress-track">
        <div style={{ width: `${percentage}%` }} />
      </div>
      <strong>{formatProgress(page, total)}</strong>
    </div>
  );
}

function EmptyWorkspace({ loading }) {
  return (
    <div className="empty-workspace">
      <BookOpen size={44} />
      <h2>{loading ? 'Abrindo biblioteca...' : 'Adicione seu primeiro capítulo'}</h2>
      <p>
        Depois do envio, você poderá alternar inglês e português na mesma página, comparar lado a lado e guardar frases
        para revisar.
      </p>
    </div>
  );
}

function Reader({ chapter, onChapterChange }) {
  const [language, setLanguage] = useState(chapter.currentLanguage || 'en');
  const [pages, setPages] = useState({
    en: chapter.pages?.en || chapter.currentPage || 1,
    pt: chapter.pages?.pt || chapter.currentPage || 1
  });
  const [pageCounts, setPageCounts] = useState({
    en: chapter.pageCounts?.en || null,
    pt: chapter.pageCounts?.pt || null
  });
  const [mode, setMode] = useState('single');
  const [zoom, setZoom] = useState(1);
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [notes, setNotes] = useState([]);
  const [vocabulary, setVocabulary] = useState([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setLanguage(chapter.currentLanguage || 'en');
    setPages({
      en: chapter.pages?.en || chapter.currentPage || 1,
      pt: chapter.pages?.pt || chapter.currentPage || 1
    });
    setPageCounts({
      en: chapter.pageCounts?.en || null,
      pt: chapter.pageCounts?.pt || null
    });
    setNotes([]);
    setVocabulary([]);
  }, [chapter.id]);

  const page = pages[language] || 1;
  const pageCount = pageCounts[language] || null;

  const setLanguagePage = useCallback((targetLanguage, updater) => {
    setPages((current) => {
      const currentPage = current[targetLanguage] || 1;
      const nextPage = typeof updater === 'function' ? updater(currentPage) : updater;
      return {
        ...current,
        [targetLanguage]: Math.max(1, nextPage)
      };
    });
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        setLanguagePage(language, (value) => Math.max(1, value - 1));
      }
      if (event.key === 'ArrowRight') {
        setLanguagePage(language, (value) => (pageCount ? Math.min(pageCount, value + 1) : value + 1));
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [language, pageCount, setLanguagePage]);

  useEffect(() => {
    let ignore = false;
    Promise.all([api.getNotes(chapter.id, page), api.getVocabulary(chapter.id, page)])
      .then(([notesPayload, vocabularyPayload]) => {
        if (!ignore) {
          setNotes(notesPayload.notes);
          setVocabulary(vocabularyPayload.vocabulary);
        }
      })
      .catch((err) => setMessage(err.message));

    return () => {
      ignore = true;
    };
  }, [chapter.id, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      api
        .updateProgress(chapter.id, { page, language, pageCount, pageCounts, pages })
        .then((payload) => onChapterChange(payload.chapter))
        .catch((err) => setMessage(err.message));
    }, 450);

    return () => window.clearTimeout(timer);
  }, [chapter.id, language, onChapterChange, page, pageCount, pageCounts, pages]);

  const handlePageCount = useCallback((targetLanguage, count) => {
    setPageCounts((current) => ({
      ...current,
      [targetLanguage]: count
    }));
    setPages((current) => {
      const currentPage = current[targetLanguage] || 1;
      return {
        ...current,
        [targetLanguage]: Math.min(currentPage, count)
      };
    });
  }, []);

  async function addNote(values) {
    const payload = await api.createNote(chapter.id, {
      ...values,
      page,
      language
    });
    setNotes((current) => [payload.note, ...current]);
    setMessage('Nota salva.');
  }

  async function removeNote(noteId) {
    await api.deleteNote(noteId);
    setNotes((current) => current.filter((note) => note.id !== noteId));
  }

  async function addVocabulary(values) {
    const payload = await api.createVocabulary(chapter.id, {
      ...values,
      page
    });
    setVocabulary((current) => [payload.item, ...current]);
    setMessage('Vocabulário salvo.');
  }

  async function updateVocabularyStatus(itemId, status) {
    const payload = await api.updateVocabulary(itemId, { status });
    setVocabulary((current) => current.map((item) => (item.id === itemId ? payload.item : item)));
  }

  async function removeVocabulary(itemId) {
    await api.deleteVocabulary(itemId);
    setVocabulary((current) => current.filter((item) => item.id !== itemId));
  }

  const canGoNext = pageCount ? page < pageCount : true;
  const englishFile = getChapterFile(chapter, 'en');
  const portugueseFile = getChapterFile(chapter, 'pt');
  const currentFile = getChapterFile(chapter, language);

  return (
    <div className={`reader-layout ${sidePanelOpen ? '' : 'panel-collapsed'}`}>
      <section className="reader-main">
        <header className="reader-header">
          <div className="reader-title">
            <span className="chapter-kicker">{chapter.issue || 'Capítulo'}</span>
            <h2>{chapter.title}</h2>
            {chapter.description ? <p>{chapter.description}</p> : null}
          </div>

          <div className="reader-actions">
            <SegmentedControl
              value={language}
              onChange={setLanguage}
              options={[
                { value: 'en', label: 'EN' },
                { value: 'pt', label: 'PT' }
              ]}
              icon={<Languages size={16} />}
            />
            <SegmentedControl
              value={mode}
              onChange={setMode}
              options={[
                { value: 'single', label: 'Uma' },
                { value: 'compare', label: 'Duas' }
              ]}
              icon={<Columns2 size={16} />}
            />
            <button className="icon-button" type="button" onClick={() => setSidePanelOpen((value) => !value)} aria-label="Alternar painel">
              {sidePanelOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
            </button>
          </div>
        </header>

        <div className="reader-toolbar">
          <button className="tool-button" type="button" onClick={() => setLanguagePage(language, (value) => Math.max(1, value - 1))} disabled={page <= 1}>
            <ChevronLeft size={18} />
            Anterior
          </button>
          <label className="page-control">
            <span>Página {language === 'en' ? 'EN' : 'PT'}</span>
            <input
              type="number"
              min="1"
              max={pageCount || undefined}
              value={page}
              onChange={(event) => setLanguagePage(language, clampNumber(event.target.value, 1, pageCount || 9999))}
            />
            <span>{pageCount ? `de ${pageCount}` : ''}</span>
          </label>
          <button className="tool-button" type="button" onClick={() => setLanguagePage(language, (value) => value + 1)} disabled={!canGoNext}>
            Próxima
            <ChevronRight size={18} />
          </button>
          <div className="zoom-controls">
            <button className="icon-button" type="button" onClick={() => setZoom((value) => Math.max(0.65, value - 0.1))} aria-label="Diminuir zoom">
              <ZoomOut size={18} />
            </button>
            <button className="icon-button" type="button" onClick={() => setZoom(1)} aria-label="Ajustar página">
              <Maximize2 size={17} />
            </button>
            <button className="icon-button" type="button" onClick={() => setZoom((value) => Math.min(1.8, value + 0.1))} aria-label="Aumentar zoom">
              <ZoomIn size={18} />
            </button>
          </div>
        </div>

        {mode === 'compare' ? (
          <div className="compare-controls" aria-label="Controles separados por idioma">
            <LanguagePageControl
              label="Inglês"
              shortLabel="EN"
              page={pages.en || 1}
              pageCount={pageCounts.en}
              active={language === 'en'}
              onFocus={() => setLanguage('en')}
              onPrevious={() => setLanguagePage('en', (value) => Math.max(1, value - 1))}
              onNext={() => setLanguagePage('en', (value) => (pageCounts.en ? Math.min(pageCounts.en, value + 1) : value + 1))}
              onPageChange={(nextPage) => setLanguagePage('en', clampNumber(nextPage, 1, pageCounts.en || 9999))}
            />
            <LanguagePageControl
              label="Português"
              shortLabel="PT"
              page={pages.pt || 1}
              pageCount={pageCounts.pt}
              active={language === 'pt'}
              onFocus={() => setLanguage('pt')}
              onPrevious={() => setLanguagePage('pt', (value) => Math.max(1, value - 1))}
              onNext={() => setLanguagePage('pt', (value) => (pageCounts.pt ? Math.min(pageCounts.pt, value + 1) : value + 1))}
              onPageChange={(nextPage) => setLanguagePage('pt', clampNumber(nextPage, 1, pageCounts.pt || 9999))}
            />
          </div>
        ) : null}

        <div className={`pdf-stage ${mode === 'compare' ? 'is-compare' : ''}`}>
          {mode === 'compare' ? (
            <>
              <ComicPage
                key={`${chapter.id}-en`}
                label="Inglês"
                file={englishFile}
                page={pages.en || 1}
                zoom={zoom}
                onPageCount={(count) => handlePageCount('en', count)}
              />
              <ComicPage
                key={`${chapter.id}-pt`}
                label="Português"
                file={portugueseFile}
                page={pages.pt || 1}
                zoom={zoom}
                onPageCount={(count) => handlePageCount('pt', count)}
              />
            </>
          ) : (
            <ComicPage
              key={`${chapter.id}-${language}`}
              label={languageLabels[language]}
              file={currentFile}
              page={page}
              zoom={zoom}
              onPageCount={(count) => handlePageCount(language, count)}
            />
          )}
        </div>
      </section>

      {sidePanelOpen ? (
        <StudyPanel
          language={language}
          page={page}
          direction={language === 'en' ? 'en-pt' : 'pt-en'}
          notes={notes}
          vocabulary={vocabulary}
          onAddNote={addNote}
          onRemoveNote={removeNote}
          onAddVocabulary={addVocabulary}
          onUpdateVocabulary={updateVocabularyStatus}
          onRemoveVocabulary={removeVocabulary}
        />
      ) : null}

      {message ? <Toast onClose={() => setMessage('')}>{message}</Toast> : null}
    </div>
  );
}

function ComicPage({ file, page, zoom, label, onPageCount }) {
  if (file?.type === 'cbz' || file?.type === 'cbr') {
    return <CbzPage label={label} file={file} page={page} zoom={zoom} onPageCount={onPageCount} />;
  }

  return <PdfCanvas label={label} url={file?.url} page={page} zoom={zoom} onPageCount={onPageCount} />;
}

function PdfCanvas({ url, page, zoom, label, onPageCount }) {
  const frameRef = useRef(null);
  const canvasRef = useRef(null);
  const renderTaskRef = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [width, setWidth] = useState(720);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const element = frameRef.current;
    if (!element) {
      return undefined;
    }

    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!url) {
      setStatus('error');
      return undefined;
    }

    let active = true;
    setStatus('loading');
    setPdf(null);

    const loadingTask = pdfjsLib.getDocument(url);
    loadingTask.promise
      .then((loadedPdf) => {
        if (!active) {
          loadedPdf.destroy();
          return;
        }
        setPdf(loadedPdf);
        onPageCount(loadedPdf.numPages);
        setStatus('ready');
      })
      .catch(() => {
        if (active) {
          setStatus('error');
        }
      });

    return () => {
      active = false;
      loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!pdf || !canvasRef.current) {
      return undefined;
    }

    if (page > pdf.numPages) {
      setStatus('missing');
      return undefined;
    }

    let cancelled = false;
    setStatus('rendering');

    pdf.getPage(page)
      .then((pdfPage) => {
        if (cancelled) {
          return null;
        }

        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const availableWidth = Math.max(280, width - 28);
        const fitScale = availableWidth / baseViewport.width;
        const scale = Math.min(3, Math.max(0.35, fitScale * zoom));
        const viewport = pdfPage.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        const ratio = window.devicePixelRatio || 1;

        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, viewport.width, viewport.height);

        const renderTask = pdfPage.render({ canvasContext: context, viewport });
        renderTaskRef.current = renderTask;
        return renderTask.promise;
      })
      .then(() => {
        if (!cancelled) {
          setStatus('ready');
        }
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [page, pdf, width, zoom]);

  return (
    <figure className="pdf-frame" ref={frameRef}>
      <figcaption>{label}</figcaption>
      {status !== 'ready' ? (
        <div className={`pdf-status ${status === 'error' || status === 'missing' ? 'is-error' : ''}`}>
          {status === 'loading' || status === 'rendering' ? <Loader2 className="spin" size={20} /> : null}
          {status === 'missing' ? 'Esta versão não tem essa página.' : null}
          {status === 'error' ? 'Não consegui abrir este arquivo.' : null}
        </div>
      ) : null}
      <canvas ref={canvasRef} />
    </figure>
  );
}

function CbzPage({ file, page, zoom, label, onPageCount }) {
  const [pageCount, setPageCount] = useState(null);
  const [status, setStatus] = useState('loading');
  const [errorHint, setErrorHint] = useState('');

  useEffect(() => {
    if (!file?.pagesUrl) {
      setStatus('error');
      setErrorHint('Rota da página ausente.');
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setPageCount(null);
    setErrorHint('');
    setStatus('loading');

    fetch(apiUrl(file.pagesUrl), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`A API respondeu ${response.status}.`);
        }
        return response.json();
      })
      .then((payload) => {
        if (!active) {
          return;
        }

        const count = payload.pageCount || 0;
        setPageCount(count);
        onPageCount(count || 1);
        setStatus(count ? 'rendering' : 'empty');
      })
      .catch((err) => {
        if (active && err.name !== 'AbortError') {
          setErrorHint(err.message);
          setStatus('error');
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [file?.pagesUrl]);

  useEffect(() => {
    if (!pageCount) {
      return undefined;
    }

    if (page > pageCount) {
      setErrorHint('');
      setStatus('missing');
      return undefined;
    }

    setErrorHint('');
    setStatus('rendering');
    return undefined;
  }, [page, pageCount]);

  const imageUrl = file?.pageUrlBase && pageCount && page <= pageCount ? apiUrl(`${file.pageUrlBase}/${page}`) : '';

  return (
    <figure className="pdf-frame cbz-frame">
      <figcaption>{label}</figcaption>
      {status !== 'ready' ? (
        <div className={`pdf-status ${['empty', 'error', 'missing'].includes(status) ? 'is-error' : ''}`}>
          {status === 'loading' || status === 'rendering' ? <Loader2 className="spin" size={20} /> : null}
          {status === 'empty' ? 'Este arquivo não tem imagens reconhecidas.' : null}
          {status === 'missing' ? 'Esta versão não tem essa página.' : null}
          {status === 'error' ? `Não consegui abrir este arquivo.${errorHint ? ` ${errorHint}` : ''}` : null}
        </div>
      ) : null}
      {imageUrl ? (
        <img
          className="comic-image"
          src={imageUrl}
          alt={`${label}, página ${page}`}
          style={{ width: `${Math.round(100 * zoom)}%` }}
          onLoad={() => setStatus('ready')}
          onError={() => {
            setErrorHint('A imagem da página não carregou.');
            setStatus('error');
          }}
        />
      ) : null}
    </figure>
  );
}

function StudyPanel({
  language,
  page,
  direction,
  notes,
  vocabulary,
  onAddNote,
  onRemoveNote,
  onAddVocabulary,
  onUpdateVocabulary,
  onRemoveVocabulary
}) {
  return (
    <aside className="study-panel">
      <div className="section-title">
        <NotebookTabs size={18} />
        <h2>Estudo</h2>
      </div>
      <p className="panel-context">
        Página {page} · {languageLabels[language]}
      </p>

      <DictionaryHelper direction={direction} onSave={onAddVocabulary} />
      <NoteForm onSubmit={onAddNote} />
      <VocabularyForm onSubmit={onAddVocabulary} />

      <section className="study-list">
        <h3>Notas da página</h3>
        {notes.length === 0 ? <p className="muted">Sem notas nesta página.</p> : null}
        {notes.map((note) => (
          <article className="study-item" key={note.id}>
            <button className="small-icon" type="button" onClick={() => onRemoveNote(note.id)} aria-label="Remover nota">
              <Trash2 size={14} />
            </button>
            <div className="chapter-kicker">{languageLabels[note.language]}</div>
            <strong>{note.phrase}</strong>
            {note.translation ? <p>{note.translation}</p> : null}
            {note.note ? <p className="muted">{note.note}</p> : null}
          </article>
        ))}
      </section>

      <section className="study-list">
        <h3>Vocabulário</h3>
        {vocabulary.length === 0 ? <p className="muted">Nenhum termo salvo nesta página.</p> : null}
        {vocabulary.map((item) => (
          <article className="study-item" key={item.id}>
            <button className="small-icon" type="button" onClick={() => onRemoveVocabulary(item.id)} aria-label="Remover termo">
              <Trash2 size={14} />
            </button>
            <strong>{item.term}</strong>
            {item.meaning ? <p>{item.meaning}</p> : null}
            {item.example ? <p className="muted">{item.example}</p> : null}
            <div className="status-row">
              {statusOptions.map((option) => (
                <button
                  className={item.status === option.value ? 'is-active' : ''}
                  key={option.value}
                  type="button"
                  onClick={() => onUpdateVocabulary(item.id, option.value)}
                >
                  {item.status === option.value ? <Check size={13} /> : null}
                  {option.label}
                </button>
              ))}
            </div>
          </article>
        ))}
      </section>
    </aside>
  );
}

function LanguagePageControl({
  active,
  label,
  shortLabel,
  page,
  pageCount,
  onFocus,
  onNext,
  onPageChange,
  onPrevious
}) {
  return (
    <section className={`language-page-control ${active ? 'is-active' : ''}`} onClick={onFocus}>
      <div>
        <span>{shortLabel}</span>
        <strong>{label}</strong>
      </div>
      <button type="button" onClick={(event) => {
        event.stopPropagation();
        onFocus();
        onPrevious();
      }} disabled={page <= 1} aria-label={`Página anterior em ${label}`}>
        <ChevronLeft size={17} />
      </button>
      <input
        type="number"
        min="1"
        max={pageCount || undefined}
        value={page}
        onClick={(event) => event.stopPropagation()}
        onFocus={onFocus}
        onChange={(event) => onPageChange(event.target.value)}
        aria-label={`Página atual em ${label}`}
      />
      <span className="language-page-total">{pageCount ? `de ${pageCount}` : ''}</span>
      <button type="button" onClick={(event) => {
        event.stopPropagation();
        onFocus();
        onNext();
      }} disabled={pageCount ? page >= pageCount : false} aria-label={`Próxima página em ${label}`}>
        <ChevronRight size={17} />
      </button>
    </section>
  );
}

function DictionaryHelper({ direction, onSave }) {
  const [term, setTerm] = useState('');
  const [meaning, setMeaning] = useState('');
  const [currentDirection, setCurrentDirection] = useState(direction);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCurrentDirection(direction);
  }, [direction]);

  const matches = useMemo(() => getDictionaryMatches(term), [term]);
  const trimmedTerm = term.trim();
  const trimmedMeaning = meaning.trim();
  const from = currentDirection === 'en-pt' ? 'en' : 'pt';
  const to = currentDirection === 'en-pt' ? 'pt' : 'en';

  async function saveEntry(entry = null) {
    const sourceTerm = entry ? (currentDirection === 'en-pt' ? entry.en : entry.pt) : trimmedTerm;
    const targetMeaning = entry ? (currentDirection === 'en-pt' ? entry.pt : entry.en) : trimmedMeaning;

    if (!sourceTerm) {
      return;
    }

    setSaving(true);
    try {
      await onSave({
        term: sourceTerm,
        meaning: targetMeaning,
        example: entry?.note || ''
      });
      if (!entry) {
        setTerm('');
        setMeaning('');
      }
    } finally {
      setSaving(false);
    }
  }

  function openLookup(kind) {
    if (!trimmedTerm) {
      return;
    }

    const url = kind === 'translate' ? getTranslateUrl(trimmedTerm, from, to) : getDictionaryUrl(trimmedTerm);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return (
    <section className="dictionary-card">
      <div className="section-title">
        <BookMarked size={18} />
        <h2>Dicionário</h2>
      </div>

      <SegmentedControl
        value={currentDirection}
        onChange={setCurrentDirection}
        options={[
          { value: 'en-pt', label: 'EN→PT' },
          { value: 'pt-en', label: 'PT→EN' }
        ]}
      />

      <div className="dictionary-fields">
        <input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Palavra ou frase" />
        <input value={meaning} onChange={(event) => setMeaning(event.target.value)} placeholder="Significado" />
      </div>

      <div className="dictionary-actions">
        <button className="secondary-action compact-action" type="button" onClick={() => openLookup('translate')} disabled={!trimmedTerm}>
          <ExternalLink size={15} />
          Tradutor
        </button>
        <button className="secondary-action compact-action" type="button" onClick={() => openLookup('dictionary')} disabled={!trimmedTerm}>
          <Search size={15} />
          Contexto
        </button>
        <button className="submit-button compact-action" type="button" onClick={() => saveEntry()} disabled={!trimmedTerm || saving}>
          {saving ? <Loader2 className="spin" size={15} /> : <Plus size={15} />}
          Salvar
        </button>
      </div>

      {matches.length ? (
        <div className="dictionary-results">
          {matches.map((entry) => (
            <article className="dictionary-result" key={`${entry.en}-${entry.pt}`}>
              <div>
                <strong>{entry.en}</strong>
                <p>{entry.pt}</p>
                <span>{entry.note}</span>
              </div>
              <button className="small-inline-button" type="button" onClick={() => saveEntry(entry)} disabled={saving}>
                <Plus size={14} />
              </button>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function NoteForm({ onSubmit }) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      await onSubmit({
        phrase: formData.get('phrase'),
        translation: formData.get('translation'),
        note: formData.get('note')
      });
      formRef.current?.reset();
      setOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="inline-editor">
      <button className="secondary-action" type="button" onClick={() => setOpen((value) => !value)}>
        {open ? <Minus size={16} /> : <Plus size={16} />}
        Frase difícil
      </button>
      {open ? (
        <form ref={formRef} onSubmit={handleSubmit}>
          <textarea name="phrase" rows="2" placeholder="Frase original" required />
          <textarea name="translation" rows="2" placeholder="Tradução ou sentido" />
          <textarea name="note" rows="2" placeholder="Minha observação" />
          <button className="submit-button compact" type="submit" disabled={submitting}>
            {submitting ? <Loader2 className="spin" size={15} /> : <Plus size={15} />}
            Salvar nota
          </button>
        </form>
      ) : null}
    </section>
  );
}

function VocabularyForm({ onSubmit }) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      await onSubmit({
        term: formData.get('term'),
        meaning: formData.get('meaning'),
        example: formData.get('example')
      });
      formRef.current?.reset();
      setOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="inline-editor">
      <button className="secondary-action" type="button" onClick={() => setOpen((value) => !value)}>
        {open ? <Minus size={16} /> : <Plus size={16} />}
        Palavra/expressão
      </button>
      {open ? (
        <form ref={formRef} onSubmit={handleSubmit}>
          <input name="term" placeholder="Termo em inglês" required />
          <input name="meaning" placeholder="Significado" />
          <textarea name="example" rows="2" placeholder="Exemplo ou contexto" />
          <button className="submit-button compact" type="submit" disabled={submitting}>
            {submitting ? <Loader2 className="spin" size={15} /> : <Plus size={15} />}
            Salvar termo
          </button>
        </form>
      ) : null}
    </section>
  );
}

function SegmentedControl({ value, onChange, options, icon, disabled = false }) {
  return (
    <div className={`segmented ${disabled ? 'is-disabled' : ''}`}>
      {icon}
      {options.map((option) => (
        <button
          className={value === option.value ? 'is-active' : ''}
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          disabled={disabled}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Toast({ children, tone = 'default', onClose }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 3400);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  return (
    <div className={`toast ${tone}`}>
      <span>{children}</span>
      <button type="button" onClick={onClose} aria-label="Fechar aviso">
        <X size={15} />
      </button>
    </div>
  );
}

function clampNumber(value, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function getChapterFile(chapter, language) {
  const file = chapter.files?.[language] || {
    url: chapter.pdfs?.[language],
    type: 'pdf'
  };

  return {
    ...file,
    url: apiUrl(file.url),
    pagesUrl: apiUrl(file.pagesUrl),
    pageUrlBase: apiUrl(file.pageUrlBase)
  };
}

function formatProgress(page, pageCount) {
  return pageCount ? `${page}/${pageCount}` : `pág. ${page}`;
}

function getChapterProgress(chapter) {
  const enProgress = getProgressRatio(chapter.pages?.en || chapter.currentPage, chapter.pageCounts?.en);
  const ptProgress = getProgressRatio(chapter.pages?.pt || chapter.currentPage, chapter.pageCounts?.pt);
  return Math.round(((enProgress + ptProgress) / 2) * 100);
}

function getProgressRatio(page, total) {
  if (!total) {
    return 0;
  }
  return Math.min(1, Math.max(0, page / total));
}

function sortChapters(a, b, sortBy) {
  if (sortBy === 'title') {
    return a.title.localeCompare(b.title, 'pt-BR');
  }

  if (sortBy === 'progress') {
    return getChapterProgress(b) - getChapterProgress(a);
  }

  return new Date(b.lastOpenedAt || b.updatedAt || b.createdAt) - new Date(a.lastOpenedAt || a.updatedAt || a.createdAt);
}

function getDictionaryMatches(term) {
  const query = normalizeSearch(term);
  if (!query) {
    return [];
  }

  return quickDictionary
    .filter((entry) => normalizeSearch(`${entry.en} ${entry.pt} ${entry.note}`).includes(query))
    .slice(0, 4);
}

function normalizeSearch(value = '') {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getTranslateUrl(term, from, to) {
  return `https://translate.google.com/?sl=${from}&tl=${to}&text=${encodeURIComponent(term)}&op=translate`;
}

function getDictionaryUrl(term) {
  return `https://context.reverso.net/traducao/ingles-portugues/${encodeURIComponent(term)}`;
}
