(() => {
  const form = document.getElementById('news-editor-form');
  if (!form) return;

  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const titleField = document.getElementById('news-title');
  const slugField = document.getElementById('news-slug');
  const bodyField = document.getElementById('news-body');
  const coverInput = document.getElementById('cover-image');
  const coverDrop = document.getElementById('cover-drop');
  const coverPreview = document.getElementById('cover-preview');
  const coverPreviewImage = document.getElementById('cover-preview-image');
  const imageUrlField = document.getElementById('image-url');
  const galleryInput = document.getElementById('gallery-upload');
  const galleryGrid = document.getElementById('gallery-preview-grid');
  const videoField = document.getElementById('video-url');
  const videoPreview = document.getElementById('video-preview');
  const descriptionField = document.getElementById('meta-description');
  const descriptionCount = document.getElementById('description-count');
  const previewDialogButton = document.getElementById('editor-preview-button');
  let slugEdited = Boolean(slugField.value);
  let quill;

  function makeSlug(value) {
    return value.toLowerCase().replace(/đ/g, 'd').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '').slice(0, 120);
  }

  titleField.addEventListener('input', () => {
    if (!slugEdited) slugField.value = makeSlug(titleField.value);
  });
  slugField.addEventListener('input', () => {
    slugEdited = slugField.value.trim() !== '';
  });

  function setCoverPreview(source) {
    if (!source) {
      coverPreview.hidden = true;
      coverPreviewImage.removeAttribute('src');
      return;
    }
    coverPreviewImage.src = source;
    coverPreview.hidden = false;
  }

  coverInput.addEventListener('change', () => {
    const file = coverInput.files && coverInput.files[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      coverInput.value = '';
      window.alert('Odaberite PNG, JPG ili WebP sliku.');
      return;
    }
    imageUrlField.value = '';
    setCoverPreview(URL.createObjectURL(file));
  });

  document.getElementById('remove-cover').addEventListener('click', () => {
    coverInput.value = '';
    imageUrlField.value = '';
    setCoverPreview('');
  });

  ['dragenter', 'dragover'].forEach(eventName => {
    coverDrop.addEventListener(eventName, event => {
      event.preventDefault();
      coverDrop.classList.add('is-dragging');
    });
  });
  ['dragleave', 'drop'].forEach(eventName => {
    coverDrop.addEventListener(eventName, event => {
      event.preventDefault();
      coverDrop.classList.remove('is-dragging');
    });
  });
  coverDrop.addEventListener('drop', event => {
    const files = event.dataTransfer?.files;
    if (!files || !files.length) return;
    const transfer = new DataTransfer();
    transfer.items.add(files[0]);
    coverInput.files = transfer.files;
    coverInput.dispatchEvent(new Event('change', { bubbles: true }));
  });

  async function uploadImage(file) {
    const formData = new FormData();
    formData.append('image', file);
    const response = await fetch('/admin/news/upload-image', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-CSRF-Token': csrfToken },
      body: formData
    });
    const result = await response.json();
    if (!response.ok || !result.ok || !result.image) {
      throw new Error(result.error || 'Slika nije učitana.');
    }
    return result.image;
  }

  function addGalleryImage(url) {
    const figure = document.createElement('figure');
    figure.className = 'gallery-preview-item';
    const image = document.createElement('img');
    image.src = url;
    image.alt = '';
    image.title = 'Kliknite da umetnete sliku u tekst';
    image.addEventListener('click', () => {
      if (!quill) return;
      const position = quill.getSelection(true);
      quill.insertEmbed(position.index, 'image', url, 'user');
      quill.setSelection(position.index + 1, 0, 'silent');
    });
    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.name = 'gallery_images';
    hidden.value = url;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'gallery-remove';
    remove.setAttribute('aria-label', 'Ukloni sliku');
    remove.textContent = '×';
    remove.addEventListener('click', () => figure.remove());
    figure.append(image, hidden, remove);
    galleryGrid.append(figure);
  }

  galleryGrid.addEventListener('click', event => {
    const remove = event.target.closest('.gallery-remove');
    if (remove) remove.closest('.gallery-preview-item').remove();
  });
  galleryInput.addEventListener('change', async () => {
    const files = [...(galleryInput.files || [])];
    galleryInput.value = '';
    for (const file of files) {
      try {
        addGalleryImage(await uploadImage(file));
      } catch (error) {
        console.error('Gallery image upload failed.', error);
        window.alert(error.message);
        break;
      }
    }
  });

  function videoEmbedUrl(raw) {
    let value = raw.trim();
    if (/<iframe\b/i.test(value)) {
      const parsed = new DOMParser().parseFromString(value, 'text/html');
      value = parsed.querySelector('iframe')?.getAttribute('src') || '';
    }
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:') return '';
      let videoId = '';
      if (['youtu.be', 'www.youtu.be'].includes(url.hostname)) {
        videoId = url.pathname.split('/').filter(Boolean)[0] || '';
      } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(url.hostname)) {
        videoId = url.pathname === '/watch'
          ? url.searchParams.get('v') || ''
          : url.pathname.startsWith('/embed/') ? url.pathname.split('/')[2] || '' : '';
      }
      if (/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return `https://www.youtube-nocookie.com/embed/${videoId}`;
      if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(url.hostname)) {
        const id = url.pathname.split('/').filter(Boolean).pop() || '';
        if (/^\d{1,12}$/.test(id)) return `https://player.vimeo.com/video/${id}`;
      }
    } catch (error) {
      return '';
    }
    return '';
  }

  function updateVideoPreview() {
    videoPreview.replaceChildren();
    const source = videoEmbedUrl(videoField.value);
    if (!source) {
      videoPreview.hidden = true;
      if (videoField.value.trim()) videoField.setCustomValidity('Unesite ispravnu YouTube ili Vimeo adresu ili iframe kod.');
      else videoField.setCustomValidity('');
      return;
    }
    videoField.setCustomValidity('');
    const frame = document.createElement('iframe');
    frame.src = source;
    frame.title = 'Pregled video sadržaja';
    frame.loading = 'lazy';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    videoPreview.append(frame);
    videoPreview.hidden = false;
  }
  videoField.addEventListener('input', updateVideoPreview);
  updateVideoPreview();

  function updateDescriptionCount() {
    descriptionCount.textContent = String(descriptionField.value.length);
  }
  descriptionField.addEventListener('input', updateDescriptionCount);
  updateDescriptionCount();

  const imagePicker = document.createElement('input');
  imagePicker.type = 'file';
  imagePicker.accept = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';
  imagePicker.hidden = true;
  document.body.append(imagePicker);
  imagePicker.addEventListener('change', async () => {
    const file = imagePicker.files && imagePicker.files[0];
    imagePicker.value = '';
    if (!file || !quill) return;
    try {
      const url = await uploadImage(file);
      const position = quill.getSelection(true);
      quill.insertEmbed(position.index, 'image', url, 'user');
      quill.setSelection(position.index + 1, 0, 'silent');
    } catch (error) {
      console.error('Rich-text image upload failed.', error);
      window.alert(error.message);
    }
  });

  if (window.Quill) {
    quill = new Quill('#rich-editor', {
      theme: 'snow',
      placeholder: 'Započnite pisati vijest…',
      modules: {
        toolbar: {
          container: [
            [{ header: [1, 2, 3, false] }],
            ['bold', 'italic', 'underline', 'strike'],
            [{ list: 'ordered' }, { list: 'bullet' }],
            ['blockquote', 'code-block'],
            ['link', 'image', 'custom-table'],
            ['clean']
          ],
          handlers: {
            image() { imagePicker.click(); },
            'custom-table'() {
              const table = quill.getModule('table');
              if (table) table.insertTable(3, 3);
              else window.alert('Tabela nije podržana u ovoj verziji editora.');
            }
          }
        }
      }
    });
    quill.root.setAttribute('aria-label', 'Tekst vijesti');
  } else {
    const editor = document.getElementById('rich-editor');
    editor.contentEditable = 'true';
    editor.classList.add('editor-fallback');
    editor.setAttribute('aria-label', 'Tekst vijesti');
    editor.insertAdjacentHTML('beforebegin', '<p class="editor-help">Rich-text editor se nije učitao. Tekst možete unijeti kao običan tekst.</p>');
  }

  form.addEventListener('submit', event => {
    bodyField.value = quill ? quill.root.innerHTML : document.getElementById('rich-editor').innerHTML;
    const plainText = quill ? quill.getText().trim() : bodyField.value.replace(/<[^>]*>/g, '').trim();
    if (!plainText) {
      event.preventDefault();
      window.alert('Unesite tekst vijesti prije spremanja.');
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'Spremanje…';
    }
  });

  previewDialogButton.addEventListener('click', () => {
    const category = document.getElementById('news-category');
    const image = coverPreviewImage.src && !coverPreview.hidden ? coverPreviewImage.src : '';
    window.AdminNewsPreview?.open({
      title: titleField.value,
      category: category.options[category.selectedIndex]?.text || 'Vijest',
      author: document.getElementById('news-author').value,
      created_at: new Date().toLocaleDateString('bs-BA'),
      image_url: image,
      body: quill ? quill.root.innerHTML : bodyField.value,
      video_url: videoEmbedUrl(videoField.value)
    });
  });
})();
