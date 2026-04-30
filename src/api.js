export const API_BASE =
  import.meta.env.VITE_API_BASE || (window.location.port === '5173' ? 'http://127.0.0.1:3344' : '');

export function apiUrl(path = '') {
  if (!path || /^https?:\/\//i.test(path)) {
    return path;
  }

  return `${API_BASE}${path}`;
}

async function request(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: options.body instanceof FormData ? options.headers : { 'Content-Type': 'application/json', ...options.headers }
  });

  if (response.status === 204) {
    return null;
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || 'Algo não saiu como esperado.');
  }

  return payload;
}

export const api = {
  async listChapters() {
    return request('/api/chapters');
  },

  async createChapter(formData) {
    return request('/api/chapters', {
      method: 'POST',
      body: formData
    });
  },

  async updateProgress(chapterId, progress) {
    return request(`/api/chapters/${chapterId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify(progress)
    });
  },

  async deleteChapter(chapterId) {
    return request(`/api/chapters/${chapterId}`, {
      method: 'DELETE'
    });
  },

  async getNotes(chapterId, page) {
    return request(`/api/chapters/${chapterId}/notes?page=${page}`);
  },

  async createNote(chapterId, note) {
    return request(`/api/chapters/${chapterId}/notes`, {
      method: 'POST',
      body: JSON.stringify(note)
    });
  },

  async deleteNote(noteId) {
    return request(`/api/notes/${noteId}`, {
      method: 'DELETE'
    });
  },

  async getVocabulary(chapterId, page) {
    return request(`/api/chapters/${chapterId}/vocabulary?page=${page}`);
  },

  async createVocabulary(chapterId, item) {
    return request(`/api/chapters/${chapterId}/vocabulary`, {
      method: 'POST',
      body: JSON.stringify(item)
    });
  },

  async updateVocabulary(itemId, patch) {
    return request(`/api/vocabulary/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
  },

  async deleteVocabulary(itemId) {
    return request(`/api/vocabulary/${itemId}`, {
      method: 'DELETE'
    });
  }
};
