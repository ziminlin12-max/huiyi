/* SS-Ai: static reader. Content lives in content.js; editing lives in editor.js. */
(() => {
  'use strict';

  const clone = value => JSON.parse(JSON.stringify(value));
  const text = value => value == null ? '' : String(value);
  const el = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = text(value);
    return node;
  };
  const button = (className, label, action) => {
    const node = el('button', className, label);
    node.type = 'button';
    if (action) node.addEventListener('click', action);
    return node;
  };

  // Rich text is intentionally limited to document formatting. Event handlers,
  // inline styles, embedded media, SVG, scripts and arbitrary attributes vanish.
  const allowedTags = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S',
    'H2', 'H3', 'H4', 'H5', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
    'DETAILS', 'SUMMARY', 'DIV', 'SPAN', 'TABLE', 'THEAD', 'TBODY', 'TFOOT',
    'TR', 'TH', 'TD', 'A', 'HR']);
  const blockedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED',
    'SVG', 'MATH', 'TEMPLATE', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'BUTTON']);
  const allowedClasses = new Set(['source-expand', 'source-body', 'table-scroll',
    'numbered', 'bullet']);

  function safeURL(value, media = false) {
    const raw = text(value).trim();
    if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) return '';
    if (media && /^blob:/i.test(raw)) return raw;
    if (media && /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z\d+/=]+$/i.test(raw)) return raw;
    if (/^(?:https?:|mailto:)/i.test(raw)) {
      try {
        const parsed = new URL(raw);
        if (media && !['http:', 'https:'].includes(parsed.protocol)) return '';
        return raw;
      } catch { return ''; }
    }
    // Only relative site paths and fragment links are accepted here.
    if (/^[a-z][a-z\d+.-]*:/i.test(raw) || /^[\\/]{2}/.test(raw) || raw.includes('\\')) return '';
    return raw;
  }

  function sanitizeHTML(value) {
    const source = document.createElement('template');
    source.innerHTML = text(value);
    const output = document.createElement('div');
    function appendSafe(parent, child) {
      if (child.nodeType === Node.TEXT_NODE) {
        parent.appendChild(document.createTextNode(child.textContent));
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE || blockedTags.has(child.tagName)) return;
      if (!allowedTags.has(child.tagName)) {
        [...child.childNodes].forEach(node => appendSafe(parent, node));
        return;
      }
      const clean = document.createElement(child.tagName.toLowerCase());
      const classNames = [...child.classList].filter(name => allowedClasses.has(name));
      if (classNames.length) clean.className = classNames.join(' ');
      if (child.tagName === 'A') {
        const href = safeURL(child.getAttribute('href'));
        if (href) clean.setAttribute('href', href);
        if (/^https?:/i.test(href)) {
          clean.target = '_blank';
          clean.rel = 'noopener noreferrer';
        }
      }
      if (child.tagName === 'DETAILS' && child.hasAttribute('open')) clean.open = true;
      if (['TH', 'TD'].includes(child.tagName)) {
        ['colspan', 'rowspan'].forEach(name => {
          const count = Number(child.getAttribute(name));
          if (Number.isInteger(count) && count > 0 && count <= 100) clean.setAttribute(name, count);
        });
      }
      [...child.childNodes].forEach(node => appendSafe(clean, node));
      parent.appendChild(clean);
    }
    [...source.content.childNodes].forEach(node => appendSafe(output, node));
    return output.innerHTML;
  }

  function normalizeContent(value) {
    if (!value || typeof value !== 'object' || Number(value.schemaVersion) !== 1) {
      throw new Error('内容文件版本不正确，请导入 SS-Ai 版本 1 的内容文件。');
    }
    if (!Array.isArray(value.lessons) || value.lessons.length !== 8) {
      throw new Error('请保留六篇思维地图教程和两篇专题教程，共八篇。');
    }
    const incoming = clone(value);
    const ids = new Set();
    incoming.lessons = incoming.lessons.map((lesson, index) => {
      if (!lesson || typeof lesson !== 'object') throw new Error('第 ' + (index + 1) + ' 篇教程格式不正确。');
      if (!/^[a-z\d][a-z\d_-]{0,79}$/i.test(text(lesson.id)) || ids.has(lesson.id)) {
        throw new Error('教程需要互不重复的稳定 ID。');
      }
      ids.add(lesson.id);
      if (!['image', 'video'].includes(lesson.type)) throw new Error('教程类型必须为 image 或 video。');
      lesson.mapVisible = lesson.mapVisible !== false;
      ['title', 'desc', 'label', 'keys', 'exercise', 'prompt'].forEach(key => { lesson[key] = text(lesson[key]); });
      ['prep', 'steps', 'notes', 'checks'].forEach(key => {
        if (!Array.isArray(lesson[key])) lesson[key] = [];
        lesson[key] = lesson[key].map(text);
      });
      lesson.supplement = sanitizeHTML(lesson.supplement);
      lesson.gallery = Array.isArray(lesson.gallery) ? lesson.gallery.map(item => {
        const clean = item && typeof item === 'object' ? { ...item } : {};
        clean.type = ['image', 'gif', 'video', 'hover', 'placeholder'].includes(clean.type) ? clean.type : 'placeholder';
        ['title', 'caption', 'alt'].forEach(key => { clean[key] = text(clean[key]); });
        clean.src = safeURL(clean.src, true);
        clean.poster = safeURL(clean.poster, true);
        return clean;
      }) : [];
      return lesson;
    });
    if (incoming.lessons.filter(lesson => lesson.type === 'image').length !== 4 || incoming.lessons.filter(lesson => lesson.type === 'video').length !== 4) {
      throw new Error('首页卡片需要四篇生图教程和四篇生视频教程。');
    }
    if (['image', 'video'].some(type => incoming.lessons.filter(lesson => lesson.type === type && lesson.mapVisible).length !== 3)) {
      throw new Error('思维地图需保留三篇生图和三篇生视频教程；新增专题卡请从思维地图隐藏。');
    }
    incoming.site = incoming.site && typeof incoming.site === 'object' && !Array.isArray(incoming.site) ? incoming.site : {};
    Object.keys(incoming.site).forEach(key => {
      if (key !== 'faq') incoming.site[key] = text(incoming.site[key]);
    });
    if (Array.isArray(incoming.site.faq)) {
      incoming.site.faq = incoming.site.faq.map(item => ({
        category: item && item.category === 'video' ? 'video' : 'image',
        question: text(item && item.question), answer: text(item && item.answer)
      }));
    } else delete incoming.site.faq;
    incoming.sharedGuides = Array.isArray(incoming.sharedGuides) ? incoming.sharedGuides.map(guide => ({
      title: text(guide && guide.title), html: sanitizeHTML(guide && guide.html)
    })) : [];
    const promptCatalog = value.promptCatalog && typeof value.promptCatalog === 'object' ? value.promptCatalog : {};
    incoming.promptCatalog = {
      title: text(promptCatalog.title || '提示词总览'),
      subtitle: text(promptCatalog.subtitle || ''),
      sections: Array.isArray(promptCatalog.sections) ? promptCatalog.sections.map((section, sectionIndex) => ({
        id: /^[a-z\d][a-z\d_-]{0,79}$/i.test(text(section && section.id)) ? text(section.id) : 'prompt-section-' + (sectionIndex + 1),
        number: text(section && section.number), title: text(section && section.title),
        subtitle: text(section && section.subtitle), ribbon: text(section && section.ribbon),
        entries: Array.isArray(section && section.entries) ? section.entries.map((entry, entryIndex) => ({
          id: /^[a-z\d][a-z\d_-]{0,79}$/i.test(text(entry && entry.id)) ? text(entry.id) : 'prompt-' + sectionIndex + '-' + entryIndex,
          kind: ['prompt','guide','playbook'].includes(text(entry && entry.kind)) ? text(entry.kind) : 'prompt',
          title: text(entry && entry.title), source: text(entry && entry.source),
          summary: text(entry && entry.summary), prompt: text(entry && entry.prompt), note: text(entry && entry.note),
          steps: Array.isArray(entry && entry.steps) ? entry.steps.map(text) : [],
          placeholders: Array.isArray(entry && entry.placeholders) ? entry.placeholders.map(text) : [],
          media: Array.isArray(entry && entry.media) ? entry.media.map(item => ({
            src: safeURL(item && item.src, true), alt: text(item && item.alt), caption: text(item && item.caption)
          })) : []
        })) : []
      })) : []
    };
    return incoming;
  }

  const publishedContent = clone(window.SSAI_CONTENT);
  let content = normalizeContent(publishedContent);
  const defaultSite = clone(content.site);
  let lessons = content.lessons;
  let currentLessonId = null;
  let mediaResolver = path => path;
  let activeFilter = 'all';

  const desktop = document.querySelector('#desktopNodes');
  const mobile = document.querySelector('#mobileNodes');
  const cards = document.querySelector('#cards');
  const input = document.querySelector('#searchInput');
  const lessonDialog = document.querySelector('#lessonDialog');
  const promptPage = document.querySelector('#promptPage');
  const promptPageContent = document.querySelector('#promptPageContent');
  const promptDirectory = document.querySelector('#promptDirectory');
  let promptPageRendered = false;
  const svgPaths = [...document.querySelectorAll('.mindmap svg path')];
  const artwork = {
    'image-reverse': 'art-image-1', 'image-advertising': 'art-image-2',
    'image-lifestyle': 'art-image-3', 'video-hooks': 'art-video-1',
    'video-script': 'art-video-2', 'video-analysis': 'art-video-3',
    'video-face-consistency': 'art-video-face', 'image-brand-logo': 'art-image-logo'
  };
  const artHints = {
    'image-reverse': '主体 · 构图 · 光线', 'image-advertising': '人群 · 卖点 · 版位',
    'image-lifestyle': '场景 · 光线 · 质感', 'video-hooks': '痛点 · 画面 · 承接',
    'video-script': '时码 · 镜头 · 口播', 'video-analysis': '结构 · 节奏 · 改写',
    'video-face-consistency': '固定人物 · 短镜头 · 逐帧校验', 'image-brand-logo': '无字底图 · 官方素材 · 后期合成'
  };

  function resolveMedia(path) {
    const canonical = safeURL(path, true);
    if (!canonical) return '';
    try { return safeURL(mediaResolver(canonical) || canonical, true); }
    catch { return canonical; }
  }

  function pulseBranch(type) {
    svgPaths.forEach((path, index) => path.classList.toggle('active', type === 'image' ? index === 0 : type === 'video' ? index === 1 : false));
  }

  function multiline(node, value) {
    node.replaceChildren();
    text(value).split('\n').forEach((line, index) => {
      if (index) node.appendChild(document.createElement('br'));
      node.appendChild(document.createTextNode(line));
    });
  }

  function renderSite() {
    const site = { ...defaultSite, ...content.site };
    const set = (selector, value) => {
      const node = document.querySelector(selector);
      if (node && value !== undefined) node.textContent = text(value);
    };
    if (site.title !== undefined) document.title = site.title;
    if (site.description !== undefined) document.querySelector('meta[name="description"]').content = site.description;
    document.querySelectorAll('.brand').forEach(brand => {
      const mark = brand.querySelector('.brand-mark');
      const subtitle = brand.querySelector('small');
      brand.replaceChildren();
      if (mark) brand.appendChild(mark);
      brand.appendChild(document.createTextNode(site.brandName || 'SS-Ai'));
      if (subtitle) {
        subtitle.textContent = site.brandSubtitle || '';
        brand.appendChild(subtitle);
      }
    });
    const heroTitle = document.querySelector('.hero h1');
    if (site.heroTitle !== undefined || site.heroEmphasis !== undefined) {
      multiline(heroTitle, site.heroTitle || '');
      heroTitle.appendChild(el('em', '', site.heroEmphasis || ''));
    }
    set('.hero-copy', site.heroDescription);
    set('.hero-note', site.heroNote);
    set('#mindmap .intro-row h2', site.mapTitle);
    set('#mindmap .intro-row>p', site.mapDescription);
    set('#library .section-head h2', site.libraryTitle);
    set('#library .section-head>p', site.libraryDescription);
    set('.learning-path h2', site.learningTitle);
    set('.learning-path p', site.learningDescription);
    set('#faq h2', site.faqTitle);
    if (site.faqIntro !== undefined) multiline(document.querySelector('.faq-intro'), site.faqIntro);
    if (Array.isArray(site.faq)) {
      const list = document.querySelector('#faq>div:last-child');
      list.replaceChildren();
      [['image', 'AI 生图问题'], ['video', 'AI 生视频问题']].forEach(([category, heading]) => {
        const group = el('section', 'faq-category faq-category-' + category);
        group.appendChild(el('h3', '', heading));
        site.faq.filter(item => item.category === category).forEach(item => {
          const details = el('details');
          details.append(el('summary', '', item.question), el('p', '', item.answer));
          group.appendChild(details);
        });
        list.appendChild(group);
      });
    }
    set('.footer>span:first-of-type', site.footerNote);
    set('.mind-core b', site.brandName);
    set('.mind-core small', site.brandSubtitle);
    set('.boot-copy strong', site.brandName);
    const bootBrand = document.querySelector('.boot-copy strong');
    if (bootBrand) bootBrand.append(document.createElement('br'), el('em', '', site.brandSubtitle));
  }

  function makeGarland() {
    const wrap = el('div', 'prompt-garland');
    wrap.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 620 52'); svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', 'M3 8 C110 47 191 4 310 28 C426 51 514 5 617 13'); svg.append(path);
    for (let i = 0; i < 14; i++) {
      const x = 18 + i * 45, y = i % 2 ? 15 : 21;
      for (const side of [-1, 1]) {
        const leaf = document.createElementNS(svg.namespaceURI, 'ellipse');
        leaf.setAttribute('cx', String(x + side * 5)); leaf.setAttribute('cy', String(y + (i % 3) * 1.4));
        leaf.setAttribute('rx', '7'); leaf.setAttribute('ry', '2.7'); leaf.setAttribute('transform', `rotate(${side * 31} ${x + side * 5} ${y})`);
        leaf.setAttribute('class', 'garland-leaf'); svg.append(leaf);
      }
      if (i % 2 === 0) {
        const bulb = document.createElementNS(svg.namespaceURI, 'circle');
        bulb.setAttribute('cx', String(x)); bulb.setAttribute('cy', String(y + 12)); bulb.setAttribute('r', i % 4 ? '3' : '4'); bulb.setAttribute('class', 'garland-light'); svg.append(bulb);
      }
      if (i % 4 === 1) {
        const berry = document.createElementNS(svg.namespaceURI, 'circle');
        berry.setAttribute('cx', String(x + 5)); berry.setAttribute('cy', String(y - 3)); berry.setAttribute('r', '2.6'); berry.setAttribute('class', 'garland-berry'); svg.append(berry);
      }
    }
    wrap.append(svg); return wrap;
  }

  function renderPromptDirectory() {
    if (!promptDirectory) return;
    promptDirectory.replaceChildren();
    const sections = content.promptCatalog.sections || [];
    sections.forEach(section => {
      const link = el('a', 'prompt-directory-card');
      link.href = '#prompts/' + section.id; link.dataset.openPromptSection = section.id;
      const art = el('div', 'prompt-directory-art');
      const firstMedia = section.entries.flatMap(entry => entry.media || []).find(item => item.src);
      if (firstMedia) {
        const img = el('img'); img.src = mediaResolver(firstMedia.src); img.alt = firstMedia.alt || section.title; img.loading = 'lazy'; art.append(img);
      } else art.append(el('b', '', section.number || '✦'));
      const copy = el('div', 'prompt-directory-copy');
      copy.append(el('small', '', 'CHAPTER ' + (section.number || '✦') + '　·　' + section.entries.length + ' 项'), el('strong', '', section.title), el('span', '', section.subtitle));
      link.append(art, copy); promptDirectory.append(link);
    });
  }

  function renderPromptPage() {
    if (!promptPageContent) return;
    promptPageContent.replaceChildren();
    const catalog = content.promptCatalog || { title: '提示词总览', subtitle: '', sections: [] };
    const hero = el('header', 'prompt-hero');
    hero.append(el('span', 'prompt-float f1', '✦'), el('span', 'prompt-float f2', '✧'), el('span', 'prompt-float f3', '❄'), el('span', 'prompt-float f4', '✦'));
    hero.append(el('div', 'prompt-kicker', 'SS—AI　/　HOLIDAY CREATIVE LIBRARY'));
    const title = el('h1'); title.id = 'promptPageTitle'; title.append(document.createTextNode('一份有温度的 '), el('em', '', catalog.title||'提示词总览')); hero.append(title);
    hero.append(el('p', '', catalog.subtitle));
    const meta = el('div', 'prompt-hero-meta');
    meta.append(el('span', '', '❄　' + catalog.sections.length + ' 个创作专题'), el('span', '', '✦　参考图来自你的 Word'), el('span', '', '✧　可复制 · 可继续补图'));
    hero.append(meta, makeGarland()); promptPageContent.append(hero);
    const snow = [['s1','❄'],['s2','✧'],['s3','✦'],['s4','❄']];
    snow.forEach(([cls, symbol]) => { const node = el('span', 'prompt-snow ' + cls, symbol); node.setAttribute('aria-hidden','true'); promptPageContent.append(node); });

    catalog.sections.forEach(section => {
      const block = el('section', 'prompt-section'); block.id = 'promptSection-' + section.id;
      const heading = el('div', 'prompt-section-heading');
      heading.append(el('span','prompt-section-number',section.number || '✦'));
      const headingCopy = el('div'); headingCopy.append(el('h2','',section.title),el('p','',section.subtitle));
      heading.append(headingCopy, el('span','prompt-ribbon',section.ribbon)); block.append(heading);
      section.entries.forEach((entry, entryIndex) => {
        const card = el('article','prompt-entry'); card.dataset.promptId = entry.id;
        const ornament = el('span','prompt-ornament' + (entryIndex % 3 === 1 ? ' red' : entryIndex % 3 === 2 ? ' green' : ''));
        ornament.setAttribute('aria-hidden','true'); card.append(ornament);
        const copy = el('div','prompt-entry-copy');
        const badge = el('div','prompt-entry-meta'); badge.append(el('span','',entry.kind === 'playbook' ? '创作方法' : entry.kind === 'guide' ? '视觉检查' : '提示词'), el('span','prompt-source',entry.source));
        copy.append(badge,el('h3','',entry.title),el('p','prompt-entry-summary',entry.summary));
        if (entry.prompt) {
          const hint = el('div','prompt-prompt-hint',entry.prompt.replace(/\s+/g,' ').slice(0,132) + (entry.prompt.length > 132 ? '…' : ''));
          copy.append(hint);
        }
        if (entry.note) copy.append(el('p','prompt-rule-note',entry.note));
        if (entry.kind === 'playbook') {
          const steps = el('div','prompt-steps');
          entry.steps.forEach((step,index) => { const row=el('div','prompt-step'); row.append(el('b','',String(index+1).padStart(2,'0')),el('span','',step)); steps.append(row); });
          copy.append(steps);
        }
        const actions = el('div','prompt-entry-actions');
        if (entry.prompt) {
          const details = el('details','prompt-full'), summary = el('summary','',entry.kind === 'guide' ? '展开完整创作规则' : '展开完整提示词');
          details.append(summary,el('pre','prompt-text',entry.prompt)); copy.append(details);
          const copyButton = el('button','prompt-copy','复制' + (entry.kind === 'guide' ? '参考规则' : '提示词') + ' ↗');
          copyButton.type='button'; copyButton.addEventListener('click',async()=>{
            try { await navigator.clipboard.writeText(entry.prompt); copyStatus.textContent='已复制 ✓'; }
            catch { const range=document.createRange();range.selectNodeContents(details.querySelector('.prompt-text'));const selection=getSelection();selection.removeAllRanges();selection.addRange(range);copyStatus.textContent='已选中，请手动复制'; }
          });
          actions.append(copyButton);
        }
        const editImages = el('a','','管理参考图　↗'); editImages.href='#manageContent';
        editImages.addEventListener('click',event=>{event.preventDefault();window.dispatchEvent(new CustomEvent('ssai:edit-prompts',{detail:{id:entry.id}}));});
        actions.append(editImages); copy.append(actions);
        const copyStatus=el('div','prompt-copy-status');copyStatus.setAttribute('aria-live','polite');copy.append(copyStatus);

        const visual = el('div','prompt-entry-visual');
        const gallery = el('div','prompt-gallery');
        (entry.media||[]).forEach(item=>{
          if (!item.src) return;
          const figure=el('figure','prompt-reference'),img=el('img');img.src=mediaResolver(item.src);img.alt=item.alt||item.caption||entry.title;img.loading='lazy';
          figure.append(img,el('figcaption','',item.caption||item.alt||'效果参考'));gallery.append(figure);
        });
        const placeholderNames = entry.placeholders && entry.placeholders.length ? entry.placeholders : ['添加自己的效果参考图'];
        if (placeholderNames.length === 1 && gallery.children.length === 1) placeholderNames.push('再放一张对照参考图');
        if (placeholderNames.length === 1 && gallery.children.length === 0) placeholderNames.push('可以继续添加参考图');
        placeholderNames.forEach(label=>{const slot=el('div','prompt-reference upload-slot');slot.append(el('div','',''));slot.firstChild.append(el('span','','✦'),el('strong','',label));gallery.append(slot);});
        if (!gallery.children.length) { const slot=el('div','prompt-reference upload-slot');slot.append(el('span','','✦'),el('strong','','添加效果参考图'));gallery.append(slot); }
        if (gallery.children.length === 1) gallery.classList.add('single');
        visual.append(gallery,el('div','prompt-entry-visual-note','Word 参考图已放入　·　虚线框预留给你的效果图'));
        card.append(copy,visual); block.append(card);
      });
      promptPageContent.append(block);
    });
    const footer=el('footer','prompt-page-footer');footer.append(el('span','','保持产品事实不变，让画面表达更有方向。'),buttonLink('#top','返回首页 ↑'));promptPageContent.append(footer);
    promptPageRendered=true;
    function buttonLink(href,label){const a=el('a','',label);a.href=href;return a;}
  }

  function showPromptPage(sectionId = null, updateHistory = false) {
    if (updateHistory) {
      const hash = sectionId ? '#prompts/' + sectionId : '#prompts';
      if (location.hash !== hash) history.pushState(null,'',hash);
    }
    closeNav(); promptPage.hidden=false; document.body.classList.add('prompts-open');
    updatePageNavigation(true);
    if (!promptPageRendered) renderPromptPage();
    document.title=(content.promptCatalog.title||'提示词总览')+' · '+(content.site.title||'SS-Ai');
    requestAnimationFrame(()=>{
      if (sectionId) document.querySelector('#promptSection-'+CSS.escape(sectionId))?.scrollIntoView({behavior:'smooth',block:'start'});
      else window.scrollTo({top:0,behavior:'smooth'});
    });
  }

  function updatePageNavigation(isPromptPage) {
    document.querySelectorAll('.nav-page-link').forEach(link => {
      const active = link.id === (isPromptPage ? 'navPrompts' : 'navHome');
      link.classList.toggle('current', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function showHomePage(targetHash = '#top', updateHistory = false) {
    if (updateHistory && location.hash !== targetHash) history.pushState(null, '', targetHash);
    closeNav();
    if (promptPage) promptPage.hidden = true;
    document.body.classList.remove('prompts-open');
    document.title=content.site.title||defaultSite.title||'SS-Ai基础问答';
    updatePageNavigation(false);
    requestAnimationFrame(() => {
      if (targetHash === '#top' || !targetHash) window.scrollTo({ top: 0, behavior: 'instant' });
      else document.getElementById(targetHash.slice(1))?.scrollIntoView({ block: 'start' });
    });
  }

  function syncPromptRoute() {
    const match=location.hash.match(/^#prompts(?:\/([a-z\d_-]+))?$/i);
    if (match) showPromptPage(match[1]||null,false);
    else showHomePage(location.hash || '#top', false);
  }

  function updateCards() {
    let count = 0;
    const query = input.value.trim().toLowerCase();
    cards.querySelectorAll('.lesson-card').forEach(card => {
      const visible = (activeFilter === 'all' || card.dataset.type === activeFilter) && card.dataset.search.includes(query);
      card.hidden = !visible;
      if (visible) count++;
    });
    document.querySelector('#empty').style.display = count ? 'none' : 'block';
  }

  function renderLessons() {
    desktop.replaceChildren();
    mobile.replaceChildren();
    cards.replaceChildren();
    const groups = { image: [], video: [] };
    const mapGroups = { image: [], video: [] };
    lessons.forEach((lesson, index) => {
      const item = { lesson, index };
      groups[lesson.type].push(item);
      if (lesson.mapVisible) mapGroups[lesson.type].push(item);
    });

    ['image', 'video'].forEach((type, groupIndex) => {
      const group = el('section', 'map-mobile-group' + (type === 'video' ? ' video' : ''));
      group.appendChild(el('h3', '', (groupIndex ? '02 / 生视频' : '01 / 生图创作')));
      mapGroups[type].forEach(({ lesson, index }, position) => {
        const slot = position + (type === 'video' ? 4 : 1);
        const node = button('mind-node ' + (type === 'video' ? 'video ' : '') + 'map-n' + slot, undefined, () => openLesson(index));
        node.dataset.index = index;
        node.dataset.lessonId = lesson.id;
        node.append(el('small', '', (type === 'image' ? 'IMAGE' : 'VIDEO') + ' GUIDE　' + String(position + 1).padStart(2, '0')),
          el('strong', '', lesson.title), el('span', '', lesson.label + '　·　' + lesson.steps.length + ' 步'));
        node.addEventListener('mouseenter', () => pulseBranch(type));
        node.addEventListener('mouseleave', () => pulseBranch(null));
        desktop.appendChild(node);
        const compact = button('map-mobile-node', undefined, () => openLesson(index));
        compact.dataset.lessonId = lesson.id;
        compact.append(el('b', '', lesson.title), el('span', '', lesson.steps.length + ' 步　↗'));
        group.appendChild(compact);
      });
      mobile.appendChild(group);
    });

    lessons.forEach((lesson, index) => {
      const type = lesson.type;
      const typeIndex = groups[type].findIndex(item => item.lesson.id === lesson.id);
      const artClass = artwork[lesson.id] || 'art-' + type + '-' + (typeIndex + 1);
      const card = button('lesson-card', undefined, () => openLesson(index));
      card.dataset.type = type;
      card.dataset.index = index;
      card.dataset.lessonId = lesson.id;
      card.dataset.search = [lesson.title, lesson.desc, lesson.label, lesson.keys, ...lesson.steps, ...lesson.notes].join(' ').toLowerCase();
      card.style.setProperty('--card-color', '#879776');
      const art = el('div', 'card-art ' + artClass);
      art.append(el('span', 'art-index', String(typeIndex + 1).padStart(2, '0') + ' / ' + (type === 'image' ? 'IMAGE STUDY' : 'MOTION STUDY')),
        el('div', 'mini-art', artClass === 'art-video-1' ? '▷' : ''), el('span', 'art-mark', 'SS—AI · FIELD GUIDE'));
      const glass = el('div', 'art-glass');
      const ai = el('span', 'art-ai');
      ai.append(el('i'), document.createTextNode(' 灵感拆解'));
      const steps = el('div', 'ai-steps');
      steps.append(el('span', '', '识别主题'), el('b', '', '→'), el('span', '', '拆解画面'), el('b', '', '→'), el('span', '', '生成方向'));
      glass.append(ai, steps, el('p', '', artHints[lesson.id] || lesson.label), el('span', 'glass-hint', '展开教程 ↗'));
      art.appendChild(glass);
      const body = el('div', 'card-content');
      const meta = el('div', 'card-meta');
      meta.append(el('span', 'chip' + (type === 'video' ? ' video' : ''), lesson.label), el('span', '', '实操指南 · ' + lesson.steps.length + ' 步'));
      const bottom = el('div', 'card-bottom');
      bottom.append(el('span', '', '提示词 · 步骤 · 问答'), el('b', '', '↗'));
      body.append(meta, el('h3', '', lesson.title), el('p', '', lesson.desc), bottom);
      card.append(art, body);
      cards.appendChild(card);
    });
    const count = document.querySelector('.filter[data-filter="all"] span');
    if (count) count.textContent = String(lessons.length).padStart(2, '0');
    document.querySelectorAll('.mega-links a[data-open]').forEach(link => {
      const type = link.dataset.lessonType || (Number(link.dataset.open) === 0 ? 'image' : 'video');
      link.dataset.lessonType = type;
      const first = groups[type][0];
      link.dataset.open = first.index;
      link.dataset.lessonId = first.lesson.id;
      link.querySelector('b').textContent = first.lesson.title;
      link.querySelector('span').textContent = first.lesson.desc;
    });
    const firstImage = groups.image[0];
    const firstLink = document.querySelector('#firstLesson');
    firstLink.dataset.lessonId = firstImage.lesson.id;
    firstLink.textContent = '从' + firstImage.lesson.label + '开始　↗';
    updateCards();
  }

  function createGallery(lesson) {
    const gallery = el('section', 'tutorial-gallery');
    gallery.setAttribute('aria-label', '教程图片与视频轮播');
    const top = el('div', 'gallery-top');
    const heading = el('div');
    heading.append(el('span', '', 'VISUAL WALKTHROUGH'), el('strong', '', '效果展示 / 操作演示'));
    top.append(heading, el('small', '', '图片与视频可左右翻页'));
    const viewport = el('div', 'gallery-viewport');
    const track = el('div', 'gallery-track');
    viewport.appendChild(track);
    const controls = el('div', 'gallery-controls');
    const dots = el('div', 'gallery-dots');
    const count = el('span', 'gallery-count');
    const arrows = el('div', 'gallery-arrows');
    const mediaItems = lesson.gallery.length ? lesson.gallery : [
      { type: 'placeholder', title: '效果展示', caption: '放入本教程的成品图片或前后对比' },
      { type: 'placeholder', title: '操作演示', caption: '放入步骤录屏或讲解视频' },
      { type: 'placeholder', title: '细节拆解', caption: '放入关键细节图、GIF 或过程片段' }
    ];
    let galleryIndex = 0;
    const dotButtons = [];
    function showSlide(index) {
      galleryIndex = (index + mediaItems.length) % mediaItems.length;
      track.style.transform = 'translateX(-' + galleryIndex * 100 + '%)';
      dotButtons.forEach((dot, position) => dot.classList.toggle('active', position === galleryIndex));
      count.textContent = String(galleryIndex + 1).padStart(2, '0') + ' / ' + String(mediaItems.length).padStart(2, '0');
      [...track.children].forEach((slide, position) => {
        if (position !== galleryIndex) slide.querySelectorAll('video').forEach(video => video.pause());
      });
    }
    mediaItems.forEach((item, index) => {
      const slide = el('div', 'gallery-slide');
      const src = resolveMedia(item.src);
      if ((item.type === 'image' || item.type === 'gif') && src) {
        const image = el('img');
        image.src = src;
        image.alt = item.alt || item.caption || lesson.title;
        slide.appendChild(image);
      } else if ((item.type === 'video' || item.type === 'hover') && src) {
        const video = el('video');
        video.src = src;
        video.controls = true;
        video.playsInline = true;
        video.preload = 'metadata';
        const poster = resolveMedia(item.poster);
        if (poster) video.poster = poster;
        if (item.type === 'hover') {
          video.muted = true;
          video.loop = true;
          video.addEventListener('pointerenter', () => video.play().catch(() => {}));
          video.addEventListener('pointerleave', () => video.pause());
        }
        slide.appendChild(video);
      } else {
        const placeholder = el('div', 'gallery-placeholder');
        placeholder.append(el('span', 'placeholder-icon', index === 1 ? '▷' : '✦'),
          el('small', '', 'SS-Ai / ' + String(index + 1).padStart(2, '0')),
          el('strong', '', item.title || '效果展示'), el('span', '', item.caption || '在内容管理中添加图片或视频'));
        slide.appendChild(placeholder);
      }
      slide.appendChild(el('div', 'gallery-caption', item.caption || item.title || lesson.title));
      track.appendChild(slide);
      const dot = button('gallery-dot' + (index === 0 ? ' active' : ''), undefined, () => showSlide(index));
      dot.setAttribute('aria-label', '转到第 ' + (index + 1) + ' 张');
      dots.appendChild(dot);
      dotButtons.push(dot);
    });
    const previous = button('gallery-arrow', '←', () => showSlide(galleryIndex - 1));
    previous.setAttribute('aria-label', '上一张');
    const next = button('gallery-arrow', '→', () => showSlide(galleryIndex + 1));
    next.setAttribute('aria-label', '下一张');
    arrows.append(previous, next);
    controls.append(dots, count, arrows);
    gallery.append(top, viewport, controls);
    gallery.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); showSlide(galleryIndex - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); showSlide(galleryIndex + 1); }
    });
    showSlide(0);
    return gallery;
  }

  function openLesson(index) {
    const lesson = lessons[index];
    if (!lesson) return;
    currentLessonId = lesson.id;
    document.querySelectorAll('#lessonContent video').forEach(video => video.pause());
    const root = document.querySelector('#lessonContent');
    root.replaceChildren();
    const typeIndex = lessons.filter(item => item.type === lesson.type).findIndex(item => item.id === lesson.id);
    root.appendChild(el('div', 'lesson-kicker', (lesson.type === 'image' ? 'IMAGE GUIDE' : 'VIDEO GUIDE') + '　/　' + String(typeIndex + 1).padStart(2, '0')));
    const title = el('h2', 'lesson-title', lesson.title);
    title.id = 'lessonTitle';
    root.appendChild(title);
    root.appendChild(el('p', 'lesson-desc', lesson.desc));
    const edit = button('edit-current-lesson', '编辑本篇', () => {
      window.dispatchEvent(new CustomEvent('ssai:edit', { detail: { id: lesson.id } }));
    });
    edit.id = 'editCurrentLesson';
    root.appendChild(edit);

    const promptSection = el('section', 'prompt-first');
    const pre = el('pre', 'prompt-box', lesson.prompt);
    const copy = button('copy', '复制提示词 ↗', async () => {
      try { await navigator.clipboard.writeText(lesson.prompt); copy.textContent = '已复制 ✓'; }
      catch {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copy.textContent = '已选中，请手动复制';
      }
    });
    promptSection.append(el('h3', 'prompt-label', '可复制的提示词模板'), pre, copy);
    root.append(promptSection, createGallery(lesson));
    const columns = el('div', 'modal-cols');
    function listBlock(heading, items, ordered = false) {
      const section = el('section', 'modal-block');
      const list = el(ordered ? 'ol' : 'ul');
      items.forEach(item => list.appendChild(el('li', '', item)));
      section.append(el('h3', '', heading), list);
      return section;
    }
    columns.append(listBlock('开始前准备', lesson.prep), listBlock('按顺序操作 · ' + lesson.steps.length + ' 步', lesson.steps, true));
    root.append(columns, listBlock('注意事项与常见错误', lesson.notes), listBlock('完成后检查', lesson.checks), el('p', 'exercise', '动手练习：' + lesson.exercise));
    if (lesson.supplement) {
      const supplement = el('section', 'lesson-source');
      const body = el('div', 'source-body');
      body.innerHTML = sanitizeHTML(lesson.supplement);
      supplement.append(el('h3', '', '实战讲解与案例'), body);
      root.appendChild(supplement);
    }
    const pager = el('nav', 'lesson-pager');
    pager.setAttribute('aria-label', '教程翻页');
    const previous = button('', '← 上一篇', () => openLesson(index - 1));
    previous.disabled = index === 0;
    const next = button('', '下一篇 →', () => openLesson(index + 1));
    next.disabled = index === lessons.length - 1;
    pager.append(previous, el('span', '', String(index + 1).padStart(2, '0') + ' / ' + String(lessons.length).padStart(2, '0') + '　' + lesson.label), next);
    root.appendChild(pager);
    // Shared reference material belongs to its stable tutorial, even after reordering.
    if (lesson.id === 'image-reverse' && content.sharedGuides.length) {
      const shared = el('section', 'lesson-source');
      shared.appendChild(el('h3', '', '延伸问答与验收'));
      content.sharedGuides.forEach(guide => {
        const details = el('details');
        const body = el('div', 'source-body');
        body.innerHTML = sanitizeHTML(guide.html);
        details.append(el('summary', '', guide.title), body);
        shared.appendChild(details);
      });
      root.appendChild(shared);
    }
    lessonDialog.style.setProperty('--lesson-tone', '#aab59b');
    if (!lessonDialog.open) lessonDialog.showModal();
    document.body.classList.add('modal-open');
    lessonDialog.scrollTop = 0;
    root.scrollTop = 0;
  }

  function applyContent(value) {
    const next = normalizeContent(value);
    const wasOpen = lessonDialog.open;
    const previousId = currentLessonId;
    content = next;
    lessons = content.lessons;
    renderSite();
    renderLessons();
    renderPromptDirectory();
    promptPageRendered = false;
    if (document.body.classList.contains('prompts-open')) {
      renderPromptPage();
      document.title=(content.promptCatalog.title||'提示词总览')+' · '+(content.site.title||'SS-Ai');
    }
    if (wasOpen) {
      const nextIndex = lessons.findIndex(lesson => lesson.id === previousId);
      if (nextIndex >= 0) openLesson(nextIndex);
      else lessonDialog.close();
    }
    window.dispatchEvent(new CustomEvent('ssai:content-applied', { detail: { lessonId: currentLessonId } }));
    return clone(content);
  }

  const shade = document.querySelector('.nav-shade');
  const navDrops = [...document.querySelectorAll('.nav-drop')];
  let navTimer;
  function closeNav() {
    navDrops.forEach(item => {
      item.classList.remove('active');
      item.querySelector('.nav-toggle').setAttribute('aria-expanded', 'false');
    });
    shade.classList.remove('visible');
    document.body.classList.remove('nav-open');
  }
  function openNav(item) {
    clearTimeout(navTimer);
    navDrops.forEach(node => {
      const active = node === item;
      node.classList.toggle('active', active);
      node.querySelector('.nav-toggle').setAttribute('aria-expanded', String(active));
    });
    shade.classList.add('visible');
    document.body.classList.add('nav-open');
  }
  navDrops.forEach(item => {
    item.addEventListener('pointerenter', () => openNav(item));
    item.addEventListener('focusin', () => openNav(item));
    item.addEventListener('pointerleave', () => { navTimer = setTimeout(closeNav, 180); });
    item.querySelector('.nav-toggle').addEventListener('click', () => item.classList.contains('active') ? closeNav() : openNav(item));
    item.querySelectorAll('.mega-menu a').forEach(link => link.addEventListener('click', closeNav));
  });
  shade.addEventListener('click', closeNav);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeNav(); });
  document.addEventListener('click', event => {
    const homeLink = event.target.closest('[data-home-page]');
    if (homeLink) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      showHomePage('#top', true);
      return;
    }
    const link = event.target.closest('[data-open-prompt], [data-open-prompt-section]');
    if (!link) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const sectionId = link.dataset.openPromptSection || link.dataset.openPrompt || null;
    showPromptPage(sectionId || null, true);
  });
  window.addEventListener('hashchange', syncPromptRoute);
  window.addEventListener('popstate', syncPromptRoute);
  document.querySelectorAll('.mega-links a[data-open]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    closeNav();
    openLesson(lessons.findIndex(lesson => lesson.id === link.dataset.lessonId));
  }));
  const treeButton = document.querySelector('#treeButton');
  const treeToggle = document.querySelector('#treeToggle');
  const treePlayground = document.querySelector('#treePlayground');
  const holidayStatus = document.querySelector('#holidayStatus');
  function toggleTree() {
    const open = !treePlayground.classList.contains('is-open');
    treePlayground.classList.toggle('is-open', open);
    treeButton.setAttribute('aria-pressed', String(open));
    if (treeToggle) {
      treeToggle.setAttribute('aria-pressed', String(open));
      treeToggle.replaceChildren(document.createTextNode(open ? '再点一次，再收一份惊喜 ' : '点亮圣诞树 '), el('span', '', '✦'));
    }
    if (holidayStatus) holidayStatus.textContent = open ? '圣诞老人、麋鹿和小礼物来啦！' : '树下藏着一些小惊喜';
    if (open) {
      treePlayground.classList.remove('burst');
      void treePlayground.offsetWidth;
      treePlayground.classList.add('burst');
    }
  }
  treeButton.addEventListener('click', toggleTree);
  if (treeToggle) treeToggle.addEventListener('click', toggleTree);
  document.querySelectorAll('.filter').forEach(filter => filter.addEventListener('click', () => {
    activeFilter = filter.dataset.filter;
    document.querySelectorAll('.filter').forEach(item => {
      item.classList.toggle('active', item === filter);
      item.setAttribute('aria-pressed', String(item === filter));
    });
    updateCards();
  }));
  input.addEventListener('input', updateCards);
  cards.addEventListener('wheel', event => {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      cards.scrollBy({ left: event.deltaY, behavior: 'auto' });
    }
  }, { passive: false });
  document.querySelector('#lessonDialog>.close').addEventListener('click', () => lessonDialog.close());
  lessonDialog.addEventListener('click', event => { if (event.target === lessonDialog) lessonDialog.close(); });
  lessonDialog.addEventListener('close', () => {
    // A queued native close event can arrive after an editor preview reopens it.
    if (lessonDialog.open) return;
    document.body.classList.toggle('modal-open', !!document.querySelector('dialog[open]'));
    lessonDialog.querySelectorAll('video').forEach(video => video.pause());
    currentLessonId = null;
  });
  document.querySelector('#firstLesson').addEventListener('click', event => {
    event.preventDefault();
    openLesson(lessons.findIndex(lesson => lesson.id === event.currentTarget.dataset.lessonId));
  });
  window.setTimeout(() => {
    document.body.classList.add('page-ready');
    document.body.classList.remove('page-booting');
  }, 1900);
  window.addEventListener('scroll', () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    document.querySelector('.progress').style.width = (max ? scrollY / max * 100 : 0) + '%';
  }, { passive: true });

  window.SiteApp = {
    getContent: () => clone(content),
    applyContent,
    openLesson,
    get currentLessonId() { return currentLessonId; },
    setMediaResolver(resolver) {
      mediaResolver = typeof resolver === 'function' ? resolver : path => path;
      if (lessonDialog.open && currentLessonId) openLesson(lessons.findIndex(lesson => lesson.id === currentLessonId));
      renderPromptDirectory();
      if (document.body.classList.contains('prompts-open')) { promptPageRendered=false; renderPromptPage(); }
    },
    sanitizeHTML
  };
  renderSite();
  renderLessons();
  renderPromptDirectory();
  syncPromptRoute();
})();
