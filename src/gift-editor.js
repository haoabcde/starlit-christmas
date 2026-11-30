const configMarker = '<script type="application/json" id="gift-config">null</script>';
const maxPhotoEdge = 1600;

function openDraft() {
  return new Promise(resolve => {
    if (!globalThis.indexedDB) return resolve(null);
    const request = indexedDB.open('starlit-christmas-maker',1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => resolve(null);
  });
}

async function readDraft(database) {
  const db = await database;
  if (!db) return null;
  return new Promise(resolve => {
    const request = db.transaction('drafts').objectStore('drafts').get('default');
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : null);
    request.onerror = () => resolve(null);
  });
}

async function saveDraft(database,nodes) {
  const db = await database;
  if (!db) return false;
  return new Promise(resolve => {
    const transaction = db.transaction('drafts','readwrite');
    transaction.oncomplete = () => resolve(true);
    transaction.onabort = transaction.onerror = () => resolve(false);
    transaction.objectStore('drafts').put(nodes,'default');
  });
}

function dataUrl(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function readPhoto(file) {
  const preview = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = preview;
    await image.decode();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const scale = Math.min(1,maxPhotoEdge/Math.max(width,height));
    let source = file;
    if (scale < 1 || file.size > 950000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(width*scale));
      canvas.height = Math.max(1,Math.round(height*scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      source = await new Promise(resolve => canvas.toBlob(resolve,'image/webp',.88));
      if (!source) throw new Error('Could not encode photo');
    }
    return {
      title:file.name.replace(/\.[^.]+$/,'').slice(0,70) || '我的照片',
      url:await dataUrl(source),
      aspect:width/height,
    };
  } finally {
    URL.revokeObjectURL(preview);
  }
}

async function embedPhoto({title,url,aspect}) {
  if (url.startsWith('data:image/')) return {title,url,aspect};
  const response = await fetch(url);
  if (!response.ok) throw new Error('照片无法加载');
  return {title,url:await dataUrl(await response.blob()),aspect};
}

async function downloadGift(photos) {
  const templateRequest = fetch('/gift-template.html').then(response => {
    if (!response.ok) throw new Error('导出模板无法加载');
    return response.text();
  });
  const [template,images] = await Promise.all([templateRequest,Promise.all(photos.map(embedPhoto))]);
  const marker = template.indexOf(configMarker);
  if (marker < 0) throw new Error('导出模板缺少照片配置');
  const json = JSON.stringify({photos:images}).replaceAll('<','\\u003c');
  const config = '<script type="application/json" id="gift-config">' + json + '</script>';
  const file = new Blob([template.slice(0,marker),config,template.slice(marker+configMarker.length)],{type:'text/html;charset=utf-8'});
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = '圣诞惊喜.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),60000);
}

const emptyNode = () => ({ id:crypto.randomUUID(), photo:null });
const isExample = photo => photo?.url.startsWith('/assets/photos/');

export function createGiftEditor({defaultPhotos,onChange,onOpen,onPreview}) {
  const byId = id => document.getElementById(id);
  const dialog = byId('settings-dialog');
  const rows = byId('settings-list');
  const status = byId('settings-status');
  const minus = byId('remove-node');
  const add = byId('add-node');
  const batch = byId('batch-photos');
  const clearExamples = byId('clear-examples');
  const preview = byId('gift-preview');
  const exportButton = byId('gift-export');
  const batchInput = byId('batch-input');
  const nodeInput = byId('node-input');
  const database = openDraft();
  let nodes = defaultPhotos.map(({id,...photo})=>({id,photo}));
  let pendingId;
  let busy = false;
  let revision = 0;

  const filledPhotos = () => nodes.flatMap(({id,photo})=>photo ? [{id,...photo}] : []);

  function setStatus(text) {
    status.hidden = !text;
    status.textContent = text;
  }

  function setBusy(value) {
    busy = value;
    for (const button of [add,batch,clearExamples,preview,exportButton,...rows.querySelectorAll('button')]) button.disabled = value;
    minus.disabled = value || nodes.length === 0;
    dialog.setAttribute('aria-busy',String(value));
  }

  function render() {
    const scrollTop = rows.scrollTop;
    byId('node-count').value = nodes.length;
    byId('settings-summary').textContent = filledPhotos().length + ' 张照片 · ' + nodes.length + ' 个挂饰';
    clearExamples.hidden = !nodes.some(node=>isExample(node.photo));
    rows.replaceChildren();
    if (!nodes.length) {
      const empty = document.createElement('p');
      empty.className = 'settings-empty';
      empty.textContent = '新增一个挂饰，或直接批量导入照片。';
      rows.append(empty);
    }
    nodes.forEach(({id,photo},index) => {
      const row = document.createElement('div');
      row.className = 'settings-row';
      const thumbnail = document.createElement('div');
      thumbnail.className = 'settings-thumbnail';
      if (photo) {
        const image = document.createElement('img');
        image.src = photo.url;
        image.alt = '';
        image.loading = 'lazy';
        thumbnail.append(image);
      }
      const info = document.createElement('div');
      const label = document.createElement('span');
      label.className = 'node-label';
      const nodeLabel = '挂饰 ' + String(index+1).padStart(2,'0');
      label.textContent = nodeLabel + (isExample(photo) ? ' · 示例' : '');
      const title = document.createElement('span');
      title.className = 'node-title';
      title.textContent = photo?.title ?? '还没有照片';
      info.append(label,title);

      const choose = document.createElement('button');
      choose.className = 'settings-button';
      choose.type = 'button';
      choose.textContent = photo ? '更换' : '选照片';
      choose.setAttribute('aria-label',nodeLabel + (photo ? ' 更换照片' : ' 选照片'));
      choose.addEventListener('click',() => { pendingId = id; nodeInput.click(); });

      const remove = document.createElement('button');
      remove.className = 'settings-icon-button';
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label','移除' + nodeLabel);
      remove.addEventListener('click',() => commit(nodes.filter(node=>node.id!==id)));

      row.append(thumbnail,info,choose,remove);
      rows.append(row);
    });
    rows.scrollTop = scrollTop;
    setBusy(busy);
  }

  function commit(next) {
    nodes = next;
    const currentRevision = ++revision;
    onChange(filledPhotos());
    render();
    void saveDraft(database,next).then(saved=> {
      if (!saved && currentRevision === revision) setStatus('本地草稿保存失败。当前照片仍可预览和导出。');
    });
  }

  async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  const ready = readDraft(database).then(stored => {
    if (!stored || revision) return;
    nodes = stored;
    onChange(filledPhotos());
  });

  async function replace(id,file) {
    let changed = false;
    await ready;
    await run(async () => {
      try {
        const image = await readPhoto(file);
        if (!nodes.some(node=>node.id===id)) return;
        commit(nodes.map(node=>node.id===id ? {...node,photo:image} : node));
        setStatus('已更新照片');
        changed = true;
      } catch {
        setStatus('图片打不开，请选择 JPG、PNG 或 WebP。');
      }
    });
    return changed;
  }

  async function open() {
    await ready;
    if (dialog.open) return;
    onOpen();
    render();
    dialog.showModal();
  }

  byId('settings-toggle').addEventListener('click',open);
  byId('settings-close').addEventListener('click',() => dialog.close());
  add.addEventListener('click',() => {
    commit([...nodes,emptyNode()]);
    rows.lastElementChild?.scrollIntoView({block:'nearest'});
    rows.lastElementChild?.querySelector('button')?.focus({preventScroll:true});
  });
  minus.addEventListener('click',() => commit(nodes.slice(0,-1)));
  clearExamples.addEventListener('click',() => {
    commit(nodes.map(node=>isExample(node.photo) ? {...node,photo:null} : node));
    setStatus('示例照片已清空。');
  });
  batch.addEventListener('click',() => batchInput.click());
  nodeInput.addEventListener('change',async () => {
    const [file] = nodeInput.files;
    nodeInput.value = '';
    if (file && pendingId) await replace(pendingId,file);
  });
  batchInput.addEventListener('change',() => {
    const files = [...batchInput.files];
    batchInput.value = '';
    if (!files.length) return;
    void run(async () => {
      const next = nodes.slice();
      let loaded = 0;
      setStatus('正在读取 ' + files.length + ' 张照片…');
      for (const file of files) {
        let image;
        try {
          image = await readPhoto(file);
        } catch {
          continue;
        }
        const vacancy = next.findIndex(node=>!node.photo);
        if (vacancy < 0) next.push({...emptyNode(),photo:image});
        else next[vacancy] = {...next[vacancy],photo:image};
        loaded++;
      }
      if (loaded) commit(next);
      const skipped = files.length-loaded;
      setStatus('已加入 ' + loaded + ' 张照片' + (skipped ? '，' + skipped + ' 张图片打不开。' : '。'));
    });
  });
  preview.addEventListener('click',() => {
    dialog.close();
    onPreview();
  });
  exportButton.addEventListener('click',() => {
    void run(async () => {
      setStatus('正在打包星空、照片和手势模型…');
      try {
        await downloadGift(filledPhotos());
        setStatus('成品已生成，可以转发下载的 HTML。');
      } catch {
        setStatus('这次导出失败。请确认制作页面仍在运行，再试一次。');
      }
    });
  });

  return { dialog,open,replace };
}
