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

  const eventForm = document.getElementById('event-form');
  if (eventForm) {
    const eventId = document.getElementById('event-id');
    const eventList = document.getElementById('events-admin-list');
    const listStatus = document.getElementById('events-list-status');
    const formStatus = document.getElementById('event-form-status');
    const submitButton = document.getElementById('event-submit');
    const cancelButton = document.getElementById('event-cancel');
    const fields = {
      title: document.getElementById('event-title'),
      date: document.getElementById('event-date'),
      time: document.getElementById('event-time'),
      location: document.getElementById('event-location'),
      description: document.getElementById('event-description'),
      annual: document.getElementById('event-annual'),
      status: document.getElementById('event-status')
    };
    let events = [];

    function setEventFormStatus(message, isError = false) {
      formStatus.textContent = message;
      formStatus.classList.toggle('is-error', isError);
    }

    function eventDateLabel(value) {
      const [year, month, day] = String(value).split('-').map(Number);
      const monthNames = ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'];
      if (!year || !monthNames[month - 1] || !day) return value;
      return `${day}. ${monthNames[month - 1]} ${year}`;
    }

    function renderEvents() {
      eventList.replaceChildren();
      if (!events.length) {
        const empty = document.createElement('p');
        empty.className = 'events-admin-empty';
        empty.textContent = 'Još nema sačuvanih događaja.';
        eventList.append(empty);
        return;
      }

      events.forEach(eventItem => {
        const card = document.createElement('article');
        card.className = 'events-admin-item';
        const copy = document.createElement('div');
        copy.className = 'events-admin-item-copy';
        const heading = document.createElement('h4');
        heading.textContent = eventItem.title;
        const date = document.createElement('p');
        date.className = 'events-admin-item-meta';
        date.textContent = `${eventDateLabel(eventItem.date)}${eventItem.time ? ` · ${eventItem.time}` : ''}${eventItem.annual ? ' · Svake godine' : ''}`;
        const details = document.createElement('p');
        details.className = 'events-admin-item-details';
        details.textContent = [eventItem.location, eventItem.description].filter(Boolean).join(' · ');
        const status = document.createElement('span');
        status.className = `status-badge status-badge--${eventItem.status === 'published' ? 'published' : 'draft'}`;
        status.textContent = eventItem.status === 'published' ? 'Objavljeno' : 'Nacrt';
        copy.append(heading, date, details, status);

        const actions = document.createElement('div');
        actions.className = 'events-admin-item-actions';
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'icon-button';
        editButton.textContent = '✎';
        editButton.setAttribute('aria-label', `Uredi događaj: ${eventItem.title}`);
        editButton.addEventListener('click', () => {
          eventId.value = eventItem.id;
          fields.title.value = eventItem.title;
          fields.date.value = eventItem.date;
          fields.time.value = eventItem.time || '';
          fields.location.value = eventItem.location || '';
          fields.description.value = eventItem.description || '';
          fields.annual.checked = eventItem.annual === true;
          fields.status.value = eventItem.status || 'published';
          submitButton.textContent = 'Sačuvaj izmjene';
          cancelButton.hidden = false;
          setEventFormStatus('');
          eventForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
          fields.title.focus({ preventScroll: true });
        });

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'icon-button icon-button--danger';
        deleteButton.textContent = '×';
        deleteButton.setAttribute('aria-label', `Obriši događaj: ${eventItem.title}`);
        deleteButton.addEventListener('click', async () => {
          if (!window.confirm(`Obrisati događaj „${eventItem.title}”?`)) return;
          deleteButton.disabled = true;
          try {
            const response = await fetch(`/api/admin/events/${encodeURIComponent(eventItem.id)}`, {
              method: 'DELETE',
              credentials: 'same-origin',
              headers: { 'X-CSRF-Token': csrfToken }
            });
            const payload = await response.json();
            if (!response.ok || !payload.ok) throw new Error(payload.error || 'Događaj nije obrisan.');
            events = events.filter(item => item.id !== eventItem.id);
            listStatus.textContent = events.length
              ? `${events.length} sačuvanih događaja.`
              : 'Nema događaja za prikaz.';
            renderEvents();
            setEventFormStatus('Događaj je obrisan.');
          } catch (error) {
            console.error('Admin event could not be deleted.', error);
            deleteButton.disabled = false;
            setEventFormStatus(error.message || 'Greška pri brisanju događaja.', true);
          }
        });
        actions.append(editButton, deleteButton);
        card.append(copy, actions);
        eventList.append(card);
      });
    }

    async function loadEvents() {
      try {
        const response = await fetch('/api/admin/events', {
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store'
        });
        const payload = await response.json();
        if (!response.ok || !payload.ok || !Array.isArray(payload.events)) {
          throw new Error(payload.error || 'Događaji nisu učitani.');
        }
        events = payload.events;
        listStatus.textContent = events.length
          ? `${events.length} sačuvanih događaja.`
          : 'Nema događaja za prikaz.';
        renderEvents();
      } catch (error) {
        console.error('Admin events could not be loaded.', error);
        listStatus.textContent = error.message || 'Događaji nisu učitani. Osvježite stranicu i pokušajte ponovo.';
        listStatus.classList.add('is-error');
      }
    }

    function resetEventForm() {
      eventForm.reset();
      eventId.value = '';
      fields.date.value = todayDate();
      submitButton.textContent = 'Sačuvaj događaj';
      cancelButton.hidden = true;
      setEventFormStatus('');
    }

    function todayDate() {
      const today = new Date();
      return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    }

    cancelButton.addEventListener('click', resetEventForm);
    eventForm.addEventListener('submit', async event => {
      event.preventDefault();
      submitButton.disabled = true;
      setEventFormStatus('');
      const payload = {
        title: fields.title.value.trim(),
        date: fields.date.value,
        time: fields.time.value,
        location: fields.location.value.trim(),
        description: fields.description.value.trim(),
        annual: fields.annual.checked,
        status: fields.status.value
      };
      const editingId = eventId.value;
      try {
        const response = await fetch(editingId
          ? `/api/admin/events/${encodeURIComponent(editingId)}`
          : '/api/admin/events', {
          method: editingId ? 'PATCH' : 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
          body: JSON.stringify(payload)
        });
        const result = await response.json();
        if (!response.ok || !result.ok || !result.event) {
          throw new Error(result.error || 'Događaj nije sačuvan.');
        }
        const existingIndex = events.findIndex(item => item.id === result.event.id);
        if (existingIndex >= 0) events[existingIndex] = result.event;
        else events.push(result.event);
        events.sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));
        listStatus.textContent = `${events.length} sačuvanih događaja.`;
        renderEvents();
        resetEventForm();
        setEventFormStatus(editingId ? 'Izmjene događaja su sačuvane.' : 'Događaj je sačuvan.');
      } catch (error) {
        console.error('Admin event could not be saved.', error);
        setEventFormStatus(error.message || 'Greška pri čuvanju događaja.', true);
      } finally {
        submitButton.disabled = false;
      }
    });

    fields.date.value = todayDate();
    loadEvents();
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
