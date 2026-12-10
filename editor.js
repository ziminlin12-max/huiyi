/* Local authoring. Published content changes only after the exported site is deployed. */
(() => {
  'use strict';
  const app = window.SiteApp;
  if (!app) return;
  const published = app.getContent();
  const clone = value => structuredClone(value);
  let working = clone(published), assets = new Map(), selectedId = working.lessons[0].id, selectedPromptId = working.promptCatalog?.sections?.[0]?.entries?.[0]?.id;
  let activeTab = 'lesson', loaded = false, busy = false, dirty = false, saveTimer;
  let dbPromise, saveQueue = Promise.resolve(), objectUrls = new Map(), revision = 0;
  let returnLessonId = null, draftSavedAt = null;
  const dialog = document.createElement('dialog');
  dialog.id = 'contentEditor'; dialog.className = 'editor-dialog';
  dialog.setAttribute('aria-labelledby', 'editorTitle');
  dialog.innerHTML = `<div class="editor-shell"><header class="editor-head"><div><small>SS—AI / CONTENT STUDIO</small><h2 id="editorTitle">内容管理</h2><p>修改文字、上传素材、调整顺序。草稿保存在此浏览器，导出发布包后可更新线上网站。</p></div><button type="button" class="editor-close" aria-label="关闭内容管理">×</button></header><div class="editor-tabs" role="tablist" aria-label="管理内容"><button type="button" role="tab" data-tab="lesson">教程文字</button><button type="button" role="tab" data-tab="media">教程图片/视频</button><button type="button" role="tab" data-tab="prompt-media">总览提示词/参考图</button><button type="button" role="tab" data-tab="site">首页与问答</button><button type="button" role="tab" data-tab="publish">保存与发布</button></div><div class="editor-body"><aside class="editor-sidebar" aria-label="内容选择和排序"></aside><section class="editor-pane" role="tabpanel" tabindex="0"></section></div><footer class="editor-bottom"><span class="editor-status" role="status" aria-live="polite">正在载入…</span><div class="editor-actions"><button class="editor-btn" type="button" data-action="save">保存草稿</button><button class="editor-btn" type="button" data-action="preview">保存并预览</button><button class="editor-btn primary" type="button" data-action="export">导出发布包 ↗</button></div></footer></div>`;
  document.body.append(dialog);
  const pane = dialog.querySelector('.editor-pane'), sidebar = dialog.querySelector('.editor-sidebar');
  const status = dialog.querySelector('.editor-status');
  const lesson = () => working.lessons.find(x => x.id === selectedId) || working.lessons[0];
  function setStatus(message, error = false) { status.textContent = message; status.classList.toggle('is-error', error); }
  function timeLabel(value) { return new Date(value).toLocaleString('zh-CN', {hour12:false}); }
  function database() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open('ssai-content-studio-v1:' + new URL('.', document.baseURI).pathname, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('草稿存储被其他标签页占用，请关闭其他内容管理窗口后重试。'));
    });
    return dbPromise;
  }
  async function readDraft() {
    const db = await database();
    return new Promise((resolve, reject) => {
      const request = db.transaction('drafts').objectStore('drafts').get('current');
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  }
  function persistDraft(showMessage = false) {
    clearTimeout(saveTimer);
    pruneUnusedAssets();
    const snapshot = {schemaVersion:1, content:clone(working), assets:[...assets], savedAt:Date.now()};
    const savedRevision = revision;
    saveQueue = saveQueue.catch(() => {}).then(async () => {
      const db = await database();
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('drafts', 'readwrite');
        transaction.objectStore('drafts').put(snapshot, 'current');
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error || new Error('保存中断'));
      });
      draftSavedAt = snapshot.savedAt;
      if (revision === savedRevision) dirty = false;
      if (revision === savedRevision) setStatus(`本机草稿已保存 · ${timeLabel(snapshot.savedAt)} · 尚未发布`);
    });
    if (showMessage) setStatus('正在保存文字和上传素材…');
    return saveQueue.catch(error => {
      dirty = true;
      setStatus('草稿保存失败：' + (error.name === 'QuotaExceededError' ? '浏览器空间不足，请立即导出发布包保存素材。' : error.message), true);
      throw error;
    });
  }
  function changed() {
    revision++; dirty = true; setStatus('有新修改 · 即将自动保存到此浏览器');
    clearTimeout(saveTimer); saveTimer = setTimeout(() => persistDraft().catch(() => {}), 650);
  }
  function resolveMedia(path) {
    if (objectUrls.has(path)) return objectUrls.get(path);
    if (!assets.has(path)) return path;
    const url = URL.createObjectURL(assets.get(path)); objectUrls.set(path, url); return url;
  }
  function mediaReferences(data) {
    const refs=data.lessons.flatMap(l=>(l.gallery||[]).flatMap(item=>[item.src,item.poster]));
    for(const section of data.promptCatalog?.sections||[])for(const entry of section.entries||[])for(const item of entry.media||[])refs.push(item.src,item.poster);
    return new Set(refs.filter(Boolean));
  }
  function pruneUnusedAssets() {
    const references=mediaReferences(working), previewReferences=mediaReferences(app.getContent());
    for(const path of assets.keys())if(!references.has(path))assets.delete(path);
    for(const [path,url] of objectUrls)if(!references.has(path)&&!previewReferences.has(path)){URL.revokeObjectURL(url);objectUrls.delete(path);}
  }
  function releaseUrls() { for (const url of objectUrls.values()) URL.revokeObjectURL(url); objectUrls.clear(); }
  app.setMediaResolver?.(resolveMedia);
  function el(tag, className, text) { const node = document.createElement(tag); if(className) node.className=className; if(text!==undefined) node.textContent=text; return node; }
  function button(text, handler, className = 'editor-btn') { const b = el('button', className, text); b.type='button'; b.onclick=handler; return b; }
  function field(label, target, key, options = {}) {
    const wrap=el('label','editor-field'), caption=el('span','',label);
    const input=el(options.multiline?'textarea':'input');
    if(!options.multiline) input.type='text';
    input.value=options.lines?(target[key]||[]).join('\n'):(target[key]||'');
    if(options.rows) input.rows=options.rows;
    if(options.required) input.required=true;
    input.addEventListener('input',()=>{
      target[key]=options.lines?input.value.split('\n').map(x=>x.trim()).filter(Boolean):input.value;
      changed();
      if(key==='title') { const name=sidebar.querySelector(activeTab==='prompt-media'?`[data-prompt-id="${selectedPromptId}"] .editor-lesson-title`:`[data-lesson-id="${selectedId}"] .editor-lesson-title`); if(name) name.textContent=input.value||'未命名'; }
    });
    wrap.append(caption,input); if(options.hint) wrap.append(el('small','editor-inline-note',options.hint)); return wrap;
  }
  function selectField(label, target, key, choices) {
    const wrap=el('label','editor-field'),caption=el('span','',label),select=el('select');
    choices.forEach(([value,name])=>{const option=el('option','',name);option.value=value;select.append(option);});
    select.value=target[key]||choices[0][0];
    select.addEventListener('change',()=>{target[key]=select.value;changed();});
    wrap.append(caption,select);return wrap;
  }
  function richField(label, target, key) {
    const wrap=el('div','editor-field'); wrap.append(el('span','',label));
    const toolbar=el('div','editor-toolbar'), editor=el('div','editor-rich');
    editor.contentEditable='true'; editor.setAttribute('role','textbox');editor.setAttribute('aria-label',label);editor.setAttribute('aria-multiline','true');
    editor.innerHTML=app.sanitizeHTML(target[key]||'');
    [['加粗','bold'],['项目列表','insertUnorderedList'],['数字列表','insertOrderedList'],['普通段落','formatBlock','p']].forEach(([name,command,value])=>{
      const b=button(name,()=>{editor.focus(); document.execCommand(command,false,value); editor.dispatchEvent(new Event('input'));},'');
      b.onmousedown=e=>e.preventDefault(); toolbar.append(b);
    });
    editor.addEventListener('input',()=>{target[key]=app.sanitizeHTML(editor.innerHTML);changed();});
    editor.addEventListener('paste',e=>{e.preventDefault();const html=e.clipboardData.getData('text/html');if(html) document.execCommand('insertHTML',false,app.sanitizeHTML(html));else document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));editor.dispatchEvent(new Event('input'));});
    editor.addEventListener('drop',e=>e.preventDefault());
    wrap.append(toolbar,editor,el('small','editor-inline-note','可直接修改正文；原有表格和分节会保留。图片与视频请在素材页添加。'));return wrap;
  }
  function group(title, open = false) { const d=el('details','editor-group');d.open=open;d.append(el('summary','',title));return d; }
  function promptEntries(){return (working.promptCatalog?.sections||[]).flatMap(section=>section.entries.map((entry,index)=>({section,entry,index})));}
  function findPrompt(id){for(const section of working.promptCatalog?.sections||[]){const entry=section.entries.find(item=>item.id===id);if(entry)return {section,entry};}return null;}
  function renderSidebar() {
    if(activeTab==='prompt-media'){
      sidebar.replaceChildren(el('p','','选择总览专题；调整顺序会同步更新第二页。选中后可编辑提示词并上传、排列效果参考图。'));
      for(const section of working.promptCatalog?.sections||[]){
      const sectionRow=el('div','editor-section-row'), sectionName=el('span','editor-section-label',section.number+' / '+section.title);
      const sectionOrder=el('div','editor-section-order');[-1,1].forEach(offset=>{const b=button(offset<0?'↑':'↓',()=>{const catalog=working.promptCatalog.sections,j=catalog.indexOf(section);[catalog[j],catalog[j+offset]]=[catalog[j+offset],catalog[j]];changed();render();},'editor-small');const j=working.promptCatalog.sections.indexOf(section)+offset;b.disabled=j<0||j>=working.promptCatalog.sections.length;b.setAttribute('aria-label',section.title+(offset<0?'专题上移':'专题下移'));sectionOrder.append(b);});
      sectionRow.append(sectionName,sectionOrder);sidebar.append(sectionRow);
        section.entries.forEach((entry,index)=>{
          const row=el('div','editor-lesson editor-prompt-item'+(entry.id===selectedPromptId?' is-selected':''));row.dataset.promptId=entry.id;
          const choose=button('',()=>{selectedPromptId=entry.id;render();},'');choose.append(el('small','',entry.source||section.title),el('span','editor-lesson-title',entry.title));
          const controls=el('div','editor-order');[-1,1].forEach(offset=>{const move=button(offset<0?'↑ 上移':'↓ 下移',()=>{const j=index+offset;[section.entries[index],section.entries[j]]=[section.entries[j],section.entries[index]];changed();render();},'');move.disabled=index+offset<0||index+offset>=section.entries.length;controls.append(move);});
          row.append(choose,controls);sidebar.append(row);
        });
      }
      return;
    }
    sidebar.replaceChildren(el('p','','上下移动会同步调整教程卡片和前后篇顺序。原有六篇教程继续对应思维地图节点；模特面部一致性与品牌 Logo 两篇专题只显示在卡片区。'));
    working.lessons.forEach((l,i)=>{
      const row=el('div','editor-lesson'+(l.id===selectedId?' is-selected':''));row.dataset.lessonId=l.id;
      const choose=button('',()=>{selectedId=l.id;if(activeTab==='site'||activeTab==='publish')activeTab='lesson';render();},'');
      choose.append(el('small','',String(i+1).padStart(2,'0')+' / '+(l.type==='image'?'生图创作':'视频创作')),el('span','editor-lesson-title',l.title));
      const controls=el('div','editor-order');
      [-1,1].forEach((offset)=>{const move=button(offset<0?'↑ 上移':'↓ 下移',()=>{const j=i+offset;[working.lessons[i],working.lessons[j]]=[working.lessons[j],working.lessons[i]];changed();renderSidebar();},'');move.disabled=i+offset<0||i+offset>=working.lessons.length;move.setAttribute('aria-label',l.title+(offset<0?'上移':'下移'));controls.append(move);});
      row.append(choose,controls);sidebar.append(row);
    });
  }
  function renderLesson() {
    const l=lesson();pane.append(el('h3','',l.title),el('p','editor-help','修改本篇的标题、提示词和操作说明。列表每行一条，顺序与教程展示一致。'));
    pane.append(field('教程标题',l,'title',{required:true}),field('简介',l,'desc',{multiline:true}));
    const grid=el('div','editor-grid');grid.append(field('分类标签',l,'label'),field('搜索关键词',l,'keys'));pane.append(grid);
    pane.append(field('提示词模板',l,'prompt',{multiline:true,rows:7}));
    [['开始前准备','prep'],['操作步骤（每行一步）','steps'],['注意事项与常见错误','notes'],['完成后检查','checks']].forEach(([name,key])=>pane.append(field(name,l,key,{multiline:true,lines:true,rows:key==='steps'?6:4})));
    pane.append(field('动手练习',l,'exercise',{multiline:true}));
    const supplement=group('实战讲解与案例 · 直接编辑正文');supplement.append(richField('案例正文',l,'supplement'));pane.append(supplement);
  }
  const extensionTypes = {png:'image',jpg:'image',jpeg:'image',webp:'image',gif:'gif',avif:'image',mp4:'video',webm:'video',ogv:'video'};
  async function addFiles(files) {
    if(!files.length) return;
    const additions=[];let total=[...assets.values()].reduce((n,b)=>n+b.size,0);
    try {
      for(const file of files) {
        const ext=file.name.split('.').pop().toLowerCase(),type=extensionTypes[ext];
        if(!type)throw new Error(`“${file.name}”格式不支持。请选择 PNG、JPG、WebP、GIF、AVIF、MP4、WebM 或 OGV。`);
        if(!file.size)throw new Error(`“${file.name}”是空文件。`);
        if(file.size>90*1024*1024)throw new Error(`“${file.name}”超过 90 MB。请压缩后上传。`);
        total+=file.size;if(total>300*1024*1024)throw new Error('本次草稿上传素材超过 300 MB，请压缩素材或先导出备份。');
        const id=crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
        const path=`media/upload-${id}.${ext}`;
        additions.push({path,file,item:{type,src:path,alt:file.name,caption:file.name.replace(/\.[^.]+$/,'')}});
      }
      const target=lesson();if(!Array.isArray(target.gallery))target.gallery=[];
      for(const item of additions){assets.set(item.path,item.file);target.gallery.push(item.item);}
      changed();renderMedia();await persistDraft();
    } catch(error){setStatus(error.message,true);}
  }
  function renderMedia() {
    pane.replaceChildren(el('h3','',lesson().title+' · 图片与视频'),el('p','editor-help','素材按下方顺序出现在宽版弹窗的轮播中。支持一次选择多张图片或多个视频。'));
    const upload=el('div','editor-upload'), input=el('input');input.type='file';input.multiple=true;input.accept='.png,.jpg,.jpeg,.webp,.gif,.avif,.mp4,.webm,.ogv';input.id='editorMediaFiles';
    const label=el('label','','添加图片 / 视频');label.htmlFor=input.id;
    input.onchange=async()=>{input.disabled=true;await addFiles([...input.files]);input.value='';input.disabled=false;};
    upload.append(label,input,el('small','','本机素材会随草稿保存在浏览器，并包含在发布包中。视频建议使用 MP4（H.264）；单个文件最大 90 MB。'));pane.append(upload);
    const gallery=lesson().gallery||[];
    if(!gallery.length) pane.append(el('div','editor-notice','还没有素材。添加后，这里会显示预览和排序按钮。'));
    gallery.forEach((item,index)=>{
      const row=el('div','editor-media'), preview=el(item.type==='video'||item.type==='hover'?'video':'img');
      if(item.src)preview.src=resolveMedia(item.src);if(preview.tagName==='VIDEO'){preview.controls=true;preview.preload='metadata';}else preview.alt=item.alt||item.caption||'教程图片';
      const fields=el('div');fields.append(field('素材说明',item,'caption'));
      if(preview.tagName==='IMG')fields.append(field('图片描述',item,'alt'));
      if(preview.tagName==='VIDEO'){
        const wrap=el('label','editor-field'), select=el('select');[['video','点击播放（带声音）'],['hover','悬停播放（静音循环）']].forEach(([value,name])=>{const option=el('option','',name);option.value=value;select.append(option);});select.value=item.type;select.onchange=()=>{item.type=select.value;changed();};wrap.append(el('span','','播放方式'),select);fields.append(wrap);
      }
      fields.append(el('span','editor-media-name',String(index+1).padStart(2,'0')+' / '+(item.src||'占位素材')));
      const controls=el('div','editor-media-controls');[-1,1].forEach(offset=>{const b=button(offset<0?'↑ 上移':'↓ 下移',()=>{const j=index+offset;[gallery[index],gallery[j]]=[gallery[j],gallery[index]];changed();renderMedia();},'editor-small');b.disabled=index+offset<0||index+offset>=gallery.length;b.setAttribute('aria-label',`第 ${index+1} 个素材${offset<0?'上移':'下移'}`);controls.append(b);});
      controls.append(button('移除',()=>{if(!confirm('从本篇草稿移除此素材？已发布网站不会立即变化。'))return;gallery.splice(index,1);changed();renderMedia();},'editor-small'));
      row.append(preview,fields,controls);pane.append(row);
    });
  }
  async function addPromptFiles(files) {
    if(!files.length)return;
    const found=findPrompt(selectedPromptId);if(!found)return;
    const additions=[];let total=[...assets.values()].reduce((n,b)=>n+b.size,0);
    try{
      for(const file of files){const ext=file.name.split('.').pop().toLowerCase();if(!['png','jpg','jpeg','webp','gif','avif'].includes(ext))throw new Error('总览参考图请使用 PNG、JPG、WebP、GIF 或 AVIF。');if(!file.size)throw new Error('选择的图片是空文件。');if(file.size>90*1024*1024)throw new Error('单张参考图不能超过 90 MB。');total+=file.size;if(total>300*1024*1024)throw new Error('本次草稿素材超过 300 MB，请先导出发布包。');const id=crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);additions.push({path:`media/prompt-upload-${id}.${ext}`,file,item:{src:`media/prompt-upload-${id}.${ext}`,alt:file.name,caption:file.name.replace(/\.[^.]+$/,'')}});}
      found.entry.media=found.entry.media||[];for(const item of additions){assets.set(item.path,item.file);found.entry.media.push(item.item);}changed();renderPromptMedia();await persistDraft();
    }catch(error){setStatus(error.message,true);}
  }
  function renderPromptMedia(){
    const found=findPrompt(selectedPromptId);if(!found){pane.append(el('h3','','提示词总览'));return;}
    const {section,entry}=found;
    pane.append(el('h3','',entry.title),el('p','editor-help','这里编辑第二页的提示词与效果参考图。文字和图片都保存在本机草稿，导出发布包后再更新线上网站。'));
    pane.append(field('专题标题',section,'title'),field('专题说明',section,'subtitle',{multiline:true,rows:2}),field('专题装饰小标题',section,'ribbon'),field('条目标题',entry,'title'),field('提示词来源标签',entry,'source'),field('简短说明',entry,'summary',{multiline:true,rows:3}));
    if(entry.note!==undefined)pane.append(field('补充说明',entry,'note',{multiline:true,rows:3}));
    pane.append(field('条目标题',entry,'title'),field('简短说明',entry,'summary',{multiline:true,rows:3}));
    if(entry.prompt!==undefined)pane.append(field(entry.kind==='guide'?'参考规则全文':'完整提示词',entry,'prompt',{multiline:true,rows:10}));
    (entry.steps||[]).forEach((step,index)=>pane.append(field('步骤 '+(index+1),entry.steps,index,{multiline:true})));
    const upload=el('div','editor-upload'),input=el('input');input.type='file';input.multiple=true;input.accept='.png,.jpg,.jpeg,.webp,.gif,.avif';input.id='editorPromptFiles';
    const label=el('label','','添加效果参考图');label.htmlFor=input.id;input.onchange=async()=>{input.disabled=true;await addPromptFiles([...input.files]);input.value='';input.disabled=false;};
    upload.append(label,input,el('small','','Word 中的原始参考图已按专题放入。你可继续添加效果图；支持多选 PNG、JPG、WebP、GIF、AVIF。'));pane.append(upload);
    const media=entry.media||[];if(!media.length)pane.append(el('div','editor-notice','当前条目还没有参考图。点击上方“添加效果参考图”。'));
    media.forEach((item,index)=>{
      const row=el('div','editor-media prompt-editor-media'),preview=el('img');preview.src=resolveMedia(item.src);preview.alt=item.alt||item.caption||entry.title;
      const fields=el('div');fields.append(field('图片说明',item,'caption'),field('无障碍描述',item,'alt'));
      fields.append(el('span','editor-media-name',String(index+1).padStart(2,'0')+' / '+item.src));
      const controls=el('div','editor-media-controls');[-1,1].forEach(offset=>{const b=button(offset<0?'↑ 上移':'↓ 下移',()=>{const j=index+offset;[media[index],media[j]]=[media[j],media[index]];changed();renderPromptMedia();},'editor-small');b.disabled=index+offset<0||index+offset>=media.length;controls.append(b);});
      controls.append(button('移除',()=>{if(!confirm('从此提示词草稿中移除此参考图？'))return;media.splice(index,1);changed();renderPromptMedia();},'editor-small'));
      row.append(preview,fields,controls);pane.append(row);
    });
  }
  function renderSite() {
    const site=working.site;pane.append(el('h3','','首页与问答'),el('p','editor-help','直接修改网站文案。配色、树形动画、思维地图布局和宽版弹窗会保留。'));
    const identity=group('网站名称与简介',true);[['网页标题','title'],['网站简介','description'],['品牌名','brandName'],['品牌副标题','brandSubtitle']].forEach(([name,key])=>identity.append(field(name,site,key)));pane.append(identity);
    const hero=group('首页首屏');hero.append(field('主标题（可换行）',site,'heroTitle',{multiline:true}),field('标题强调文字',site,'heroEmphasis'),field('首页简介',site,'heroDescription',{multiline:true}),field('首页小字',site,'heroNote'));pane.append(hero);
    const catalogGroup=group('提示词总览第二页');catalogGroup.append(field('页面标题',working.promptCatalog,'title'),field('页面介绍',working.promptCatalog,'subtitle',{multiline:true,rows:3}),el('small','editor-inline-note',`共 ${working.promptCatalog.sections.length} 个专题；可在左侧“总览提示词/参考图”页签调整专题和条目顺序。`));pane.append(catalogGroup);
    const sections=group('地图、教程库与学习路径');[['思维地图标题','mapTitle'],['思维地图说明','mapDescription'],['教程库标题','libraryTitle'],['教程库说明','libraryDescription'],['学习路径标题','learningTitle'],['学习路径说明','learningDescription'],['页脚文案','footerNote']].forEach(([name,key])=>sections.append(field(name,site,key,{multiline:key==='learningDescription'})));pane.append(sections);
    const faq=group('常见问题');faq.append(field('常见问题标题',site,'faqTitle'),field('常见问题介绍',site,'faqIntro',{multiline:true}));
    (site.faq||[]).forEach((item,index)=>{const categoryName=item.category==='video'?'生视频':'生图';const card=group(`${categoryName}问题 ${index+1} · ${item.question}`);card.append(selectField('问题分类',item,'category',[['image','AI 生图'],['video','AI 生视频']]),field('问题',item,'question'),field('回答',item,'answer',{multiline:true}));const controls=el('div','editor-toolbar');[-1,1].forEach(offset=>{const b=button(offset<0?'↑ 上移':'↓ 下移',()=>{const j=index+offset;[site.faq[index],site.faq[j]]=[site.faq[j],site.faq[index]];changed();render();},'editor-small');b.disabled=index+offset<0||index+offset>=site.faq.length;controls.append(b);});controls.append(button('移除此问题',()=>{if(confirm('从草稿中移除此问答？')){site.faq.splice(index,1);changed();render();}},'editor-small'));card.append(controls);faq.append(card);});
    faq.append(button('＋ 添加问答',()=>{site.faq.push({category:'image',question:'新的问题',answer:''});changed();render();},'editor-small'));pane.append(faq);
    const guides=group('延伸问答与验收 · 第一篇教程附录');working.sharedGuides.forEach((guide,index)=>{const section=group(`附录 ${index+1} · ${guide.title}`);section.append(field('附录标题',guide,'title'),richField('附录正文',guide,'html'));guides.append(section);});pane.append(guides);
  }
  function renderPublish() {
    pane.append(el('h3','','把修改带到线上'),el('p','editor-help','GitHub Pages 托管完整静态网站。部署后，电脑关机仍可通过公开网址访问。'));
    pane.append(el('div','editor-notice','当前修改是本机草稿。保存草稿便于下次继续；“导出发布包”会把最新文字、排序和全部引用的图片视频打包。将发布包内容提交到 GitHub 后，访客才会看到更新。'));
    const steps=el('ol','editor-publish-steps');['导出发布包并解压。','将解压后的文件提交到 GitHub 仓库根目录。','确认仓库 Settings → Pages → Source 使用 Deploy from a branch，并发布 main / (root)。','等待 GitHub Pages 更新，重新打开公开网址检查内容。'].forEach(text=>steps.append(el('li','',text)));pane.append(steps);
    pane.append(el('p','editor-inline-note','每位访客只能修改自己的本机草稿；更新线上网站需要 GitHub 仓库写入权限。'));
    const card=el('div','editor-publish-card');card.append(el('h4','','首次部署与以后更新'),el('p','','发布包包含中文 README。现有视频约 26 MB，首次上传建议用 Git 或 GitHub Desktop；网页上传单文件限额较低。以后从线上网址打开“内容管理”即可继续编辑，再导出并提交更新。'),button('导出完整发布包',exportSite,'editor-btn primary'));pane.append(card);
    const reset=el('div','editor-publish-card');reset.append(el('h4','','从当前发布版本重新开始'),el('p','','放弃此浏览器的草稿，重新载入当前网址的发布内容。请先导出需要保留的修改。'),button('载入当前发布版本',async()=>{if(!confirm('放弃此浏览器的草稿及未发布素材，载入当前发布版本？'))return;working=clone(published);assets=new Map();releaseUrls();selectedId=working.lessons[0].id;changed();render();try{await persistDraft();}catch{};}));pane.append(reset);
  }
  function render() {
    pane.querySelectorAll('video').forEach(v=>v.pause());pane.replaceChildren();renderSidebar();
    dialog.querySelectorAll('[data-tab]').forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.tab===activeTab));b.tabIndex=b.dataset.tab===activeTab?0:-1;});
    ({lesson:renderLesson,media:renderMedia,'prompt-media':renderPromptMedia,site:renderSite,publish:renderPublish})[activeTab]();pane.scrollTop=0;
  }
  async function openEditor(id) {
    if(!loaded){loaded=true;try{const stored=await readDraft();if(stored?.schemaVersion===1&&stored.content?.lessons?.length===8){working=stored.content;if(!working.promptCatalog?.sections?.length)working.promptCatalog=clone(published.promptCatalog);assets=new Map(stored.assets||[]);draftSavedAt=stored.savedAt;setStatus('已恢复本机草稿 · '+timeLabel(stored.savedAt)+' · 尚未发布');}else setStatus('当前发布版本 · 修改会自动保存为本机草稿');}catch(error){setStatus('浏览器草稿存储不可用；修改后请导出发布包。'+error.message,true);}}
    if(id&&working.lessons.some(l=>l.id===id))selectedId=id;
    const lessonDialog=document.querySelector('#lessonDialog');returnLessonId=lessonDialog.open?app.currentLessonId:null;
    if(lessonDialog.open)lessonDialog.close();
    render();if(!dialog.open)dialog.showModal();document.body.classList.add('modal-open');
  }
  function closeEditor() { if(busy)return;dialog.close(); }
  dialog.querySelector('.editor-close').onclick=closeEditor;
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.addEventListener('close',()=>{if(dialog.open)return;pane.querySelectorAll('video').forEach(v=>v.pause());document.body.classList.toggle('modal-open',!!document.querySelector('dialog[open]'));if(returnLessonId){const i=app.getContent().lessons.findIndex(l=>l.id===returnLessonId);if(i>=0)app.openLesson(i);returnLessonId=null;}});
  dialog.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;render();});
  dialog.querySelector('.editor-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...dialog.querySelectorAll('[data-tab]')],index=tabs.findIndex(t=>t.dataset.tab===activeTab);const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;activeTab=tabs[next].dataset.tab;render();tabs[next].focus();});
  dialog.querySelector('[data-action="save"]').onclick=()=>persistDraft(true).catch(()=>{});
  function validate() { for(const l of working.lessons){if(!l.title.trim())throw new Error('请为每篇教程填写标题。');if(!l.steps.length)throw new Error(`“${l.title}”至少保留一个操作步骤。`);} }
  dialog.querySelector('[data-action="preview"]').onclick=async()=>{
    try{validate();try{await persistDraft(true);}catch{}app.setMediaResolver?.(resolveMedia);app.applyContent(clone(working));returnLessonId=null;const tab=activeTab;dialog.close();if(tab==='lesson'||tab==='media')app.openLesson(working.lessons.findIndex(l=>l.id===selectedId));else if(tab!=='prompt-media')document.querySelector('#top').scrollIntoView({behavior:'smooth'});}catch(error){setStatus(error.message,true);}
  };
  async function exportSite() {
    if(busy)return;try{validate();busy=true;dialog.querySelector('.editor-body').inert=true;dialog.querySelectorAll('[data-action],[data-tab]').forEach(b=>b.disabled=true);setStatus('正在打包全部文字、图片和视频，请稍候…');try{await persistDraft();}catch{}setStatus('正在生成完整发布包…');await window.SitePublisher.exportZip(clone(working),assets);setStatus('发布包已导出 · 提交到 GitHub 后线上内容才会更新');}catch(error){setStatus('导出失败：'+error.message,true);}finally{busy=false;dialog.querySelector('.editor-body').inert=false;dialog.querySelectorAll('[data-action],[data-tab]').forEach(b=>b.disabled=false);}
  }
  dialog.querySelector('[data-action="export"]').onclick=exportSite;
  document.addEventListener('click',e=>{if(e.target.closest('#manageContent, .manage-content'))openEditor().catch(error=>setStatus(error.message,true));});
  window.addEventListener('ssai:edit',e=>{activeTab='lesson';openEditor(e.detail?.id).catch(error=>setStatus(error.message,true));});
  window.addEventListener('ssai:edit-prompts',e=>{activeTab='prompt-media';selectedPromptId=e.detail?.id||selectedPromptId;openEditor().catch(error=>setStatus(error.message,true));});
  window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
  window.ContentStudio={open:openEditor, getDraft:()=>clone(working), getAssets:()=>new Map(assets)};
})();
