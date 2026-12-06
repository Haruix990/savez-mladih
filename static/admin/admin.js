(() => {
  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const sidebar = document.getElementById('admin-sidebar');
  const menuButton = document.querySelector('.mobile-menu-button');

  if (menuButton && sidebar) {
    menuButton.addEventListener('click', () => {
      const isOpen = sidebar.classList.toggle('is-open');
      menuButton.setAttribute('aria-expanded', String(isOpen));
    });
    document.addEventListener('click', event => {
      if (!sidebar.classList.contains('is-open')) return;
      if (sidebar.contains(event.target) || menuButton.contains(event.target)) return;
      sidebar.classList.remove('is-open');
      menuButton.setAttribute('aria-expanded', 'false');
    });
  }

  document.querySelectorAll('[data-dialog-close]').forEach(button => {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  });

  const deleteDialog = document.getElementById('delete-dialog');
  const deleteForm = document.getElementById('delete-form');
  const deleteTitle = document.getElementById('delete-title');
  document.querySelectorAll('.delete-button').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.newsId;
      if (!id || !deleteDialog || !deleteForm) return;
      deleteForm.action = `/admin/news/delete/${encodeURIComponent(id)}`;
      if (deleteTitle) deleteTitle.textContent = button.dataset.newsTitle || 'ovu vijest';
      deleteDialog.showModal();
    });
  });

  const allowedTags = new Set([
    'A', 'BLOCKQUOTE', 'BR', 'CODE', 'EM', 'H1', 'H2', 'H3', 'HR', 'IMG',
    'LI', 'OL', 'P', 'PRE', 'S', 'SPAN', 'STRONG', 'TABLE', 'TBODY', 'TD',
    'TH', 'THEAD', 'TR', 'U', 'UL'
  ]);
  const safeImageUrl = value => value.startsWith('/static/uploads/news/')
    || value.startsWith('/assets/uploads/')
    || (value.startsWith('https://') && !value.startsWith('//'));

  function cleanHtml(source) {
    const parsed = new DOMParser().parseFromString(source || '', 'text/html');
    const cleanNode = node => {
      [...node.childNodes].forEach(child => {
        if (child.nodeType === Node.ELEMENT_NODE) {
          if (!allowedTags.has(child.tagName)) {
            child.replaceWith(document.createTextNode(child.textContent || ''));
            return;
          }
          [...child.attributes].forEach(attribute => {
            const name = attribute.name.toLowerCase();
            const value = attribute.value;
            const allowedLink = child.tagName === 'A' && name === 'href'
              && /^(https:\/\/|http:\/\/|mailto:|\/|#)/i.test(value)
              && !/^javascript:/i.test(value);
            const allowedImage = child.tagName === 'IMG' && name === 'src' && safeImageUrl(value);
            const allowedText = (child.tagName === 'A' && ['title', 'target', 'rel'].includes(name))
              || (child.tagName === 'IMG' && ['alt', 'width', 'height'].includes(name));
            const allowedSpan = ['TD', 'TH'].includes(child.tagName)
              && ['colspan', 'rowspan'].includes(name) && /^\d{1,2}$/.test(value);
            if (!(allowedLink || allowedImage || allowedText || allowedSpan)) {
              child.removeAttribute(attribute.name);
            }
          });
          cleanNode(child);
        } else if (child.nodeType !== Node.TEXT_NODE) {
          child.remove();
        }
      });
    };
    cleanNode(parsed.body);
    return parsed.body.innerHTML;
  }

  function renderVideo(container, value) {
    container.replaceChildren();
    if (!value) return;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:'
          || !['www.youtube-nocookie.com', 'youtube-nocookie.com', 'player.vimeo.com'].includes(url.hostname)
          || !/^\/(embed|video)\/[A-Za-z0-9_-]+$/.test(url.pathname)) return;
      const frame = document.createElement('iframe');
      frame.src = url.toString();
      frame.title = 'Video vijesti';
      frame.loading = 'lazy';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      container.append(frame);
    } catch (error) {
      console.error('Video preview URL is invalid.', error);
    }
  }

  function openPreview(item, ids) {
    const dialog = document.getElementById(ids.dialog);
    if (!dialog) return;
    const title = document.getElementById(ids.title);
    const category = document.getElementById(ids.category);
    const meta = document.getElementById(ids.meta);
    const body = document.getElementById(ids.body);
    const image = document.getElementById(ids.image);
    const video = document.getElementById(ids.video);
    title.textContent = item.title || 'Vijest bez naslova';
    category.textContent = item.category_label || item.category || 'Vijest';
    meta.textContent = `${item.author || 'Savez Mladih'} · ${item.published_at || item.created_at || ''}`;
    body.innerHTML = cleanHtml(item.body || '');
    if (item.image_url && safeImageUrl(item.image_url)) {
      image.src = item.image_url;
      image.hidden = false;
    } else {
      image.removeAttribute('src');
      image.hidden = true;
    }
    renderVideo(video, item.video_url || '');
    dialog.showModal();
  }

  const dataElement = document.getElementById('news-data');
  if (dataElement) {
    let items;
    try {
      items = JSON.parse(dataElement.textContent || '[]');
    } catch (error) {
      console.error('Admin news preview data could not be parsed.', error);
      items = [];
    }
    document.querySelectorAll('.preview-button').forEach(button => {
      button.addEventListener('click', () => {
        const item = items.find(candidate => String(candidate.id) === button.dataset.newsId);
        if (item) openPreview(item, {
          dialog: 'preview-dialog',
          title: 'preview-title',
          category: 'preview-category',
          meta: 'preview-meta',
          body: 'preview-body',
          image: 'preview-image',
          video: 'preview-video'
        });
      });
    });
  }

  document.querySelectorAll('.flash').forEach(flash => {
    window.setTimeout(() => flash.remove(), 7000);
  });

  window.AdminNewsPreview = {
    open(item) {
      openPreview(item, {
        dialog: 'editor-preview-dialog',
        title: 'editor-preview-title',
        category: 'editor-preview-category',
        meta: 'editor-preview-meta',
        body: 'editor-preview-body',
        image: 'editor-preview-image',
        video: 'editor-preview-video'
      });
    },
    csrfToken
  };
})();
