/* =========================================================
   听力模块逻辑
   ========================================================= */
(function () {
  'use strict';
  const I = window.IELTS;
  const S = I.state;

  let audio = null;           // 单个 Audio 实例
  let audioFileUrl = null;    // 当前分段的本地音频 blob url
  let practiceMode = false;   // 改错模式
  let wasRunning = false;     // 进入改错模式前计时是否在跑
  let practiceChecked = false;

  /* ---------------- 初始化 ---------------- */
  function init() {
    I.setModule('listening');
    bindTopButtons();
    bindImportModal();
    I.setupModalTabs(I.$id('importModal'));
    document.querySelectorAll('[data-close]').forEach(function (el) {
      el.addEventListener('click', function () { I.closeModal(el.dataset.close); });
    });
    I.$id('btnExportAnswers').addEventListener('click', I.exportAnswersJSON);

    // 模式切换
    I.buildModeToggle('modeToggle', onModeChange);
    // 计时控制（左上角）
    I.initTimerControls('timerControls');
    // 高亮工具栏
    I.ensureHighlightToolbar();
    // 试卷库
    I.$id('btnBank').addEventListener('click', function () {
      I.openTestBank('listening', { collectRecord: collectBankRecord, onLoad: onBankLoad });
    });
    // 音频管理
    I.$id('btnAudio').addEventListener('click', openAudioModal);

    // 恢复上次试卷
    const stored = I.getStoredTestData('listening');
    if (stored) {
      try { loadTest(stored, true); } catch (e) { console.error(e); }
    }
  }

  function bindTopButtons() {
    I.$id('btnImport').addEventListener('click', function () { I.openModal('importModal'); });
    I.$id('btnSave').addEventListener('click', function () {
      I.saveProgress(); I.toast('进度已保存到本地浏览器', 'success');
    });
    I.$id('btnSubmit').addEventListener('click', submitTest);
  }

  /* ---------------- 试卷库集成 ---------------- */
  function collectBankRecord() {
    if (!S.test) return null;
    const audioFiles = {};
    Object.keys(S.audioMap).forEach(function (sid) {
      const a = S.audioMap[sid];
      if (a && a.blob) audioFiles[sid] = { name: a.name || '', blob: a.blob };
    });
    return { id: 'listening_' + S.test.id, title: S.test.title, data: S.test, audioFiles: audioFiles };
  }

  function onBankLoad(rec) {
    loadTest(rec.data, false);
    restoreAudioBlobs(rec);
    initAudioUI();
    I.toast('已载入「' + rec.title + '」', 'success');
  }

  function restoreAudioBlobs(rec) {
    const af = rec.audioFiles || {};
    Object.keys(af).forEach(function (sid) {
      const item = af[sid];
      if (item && item.blob) {
        S.audioMap[sid] = { url: URL.createObjectURL(item.blob), name: item.name || '音频', blob: item.blob };
      }
    });
  }

  function bindImportModal() {
    I.$id('btnParseJson').addEventListener('click', parseJson);
    I.$id('btnParseText').addEventListener('click', parseTextImport);
    I.$id('btnLoadSample').addEventListener('click', function () {
      try { loadTest(window.SAMPLE.listening, false); I.closeModal('importModal'); I.toast('已加载内置听力示例', 'success'); }
      catch (e) { I.toast(e.message, 'error'); }
    });
    I.$id('jsonFileInput').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      I.readJSONFile(file).then(function (data) {
        loadTest(data, false);
        I.closeModal('importModal');
        I.toast('已导入：' + file.name, 'success');
      }).catch(function (err) { I.toast(err.message, 'error'); });
      e.target.value = '';
    });
  }

  function parseJson() {
    const text = I.$id('jsonText').value.trim();
    if (!text) { I.toast('请先粘贴 JSON 内容或上传文件', 'warn'); return; }
    try { loadTest(JSON.parse(text), false); I.closeModal('importModal'); I.toast('导入成功', 'success'); }
    catch (e) { I.toast('解析失败：' + e.message, 'error'); }
  }

  function parseTextImport() {
    const text = I.$id('textInput').value.trim();
    if (!text) { I.toast('请先粘贴题目文本', 'warn'); return; }
    try {
      const raw = I.parseText(text, 'listening');
      loadTest(raw, false);
      I.closeModal('importModal');
      I.toast('文本题目导入成功，共 ' + I.getAllQuestions().length + ' 题', 'success');
    } catch (e) { I.toast('解析失败：' + e.message, 'error'); }
  }

  /* ---------------- 加载与渲染 ---------------- */
  function loadTest(raw, silent) {
    const test = I.normalizeTest(raw, 'listening');
    const errors = I.validateTest(test);
    if (errors.length) {
      I.toast('题目数据不完整：' + errors[0], 'error');
      throw new Error(errors.join('; '));
    }
    I.rememberTestData(test, 'listening');
    S.answers = {};
    S.audioMap = {};
    S.highlights = {};
    S.currentSection = 0;
    S.status = 'idle';
    S.secondsLeft = test.duration_minutes * 60;
    if (S.timerHandle) { clearInterval(S.timerHandle); S.timerHandle = null; }

    // 恢复进度
    const prog = I.loadProgress();
    if (prog && prog.status !== 'submitted') {
      S.answers = prog.answers || {};
      if (prog.highlights) S.highlights = prog.highlights;
      if (prog.currentSection != null) S.currentSection = prog.currentSection;
      if (prog.status === 'running') S.status = 'running';
      if (prog.secondsLeft != null) S.secondsLeft = prog.secondsLeft;
    }
    S.practiceMode = practiceMode;

    renderAll();
    I.$id('sidePanel').style.display = 'block';
    initAudioUI();
    if (practiceMode) { renderPractice(); }
    if (S.status === 'running') I.startTimer(); else I.updateTimerUI();
    if (!silent && !prog) I.showStartBanner();
    S.onAnswerChange = refreshAfterAnswer;
  }

  function renderAll() {
    I.$id('testTitle').textContent = S.test.title;
    renderSectionTabs();
    renderSectionContent();
    renderAnswerSheet();
    renderNavigator();
    refreshStats();
  }

  function renderSectionTabs() {
    const box = I.$id('sectionTabs');
    box.innerHTML = '';
    S.test.sections.forEach(function (sec, i) {
      const btn = document.createElement('button');
      btn.className = 'section-tab' + (i === S.currentSection ? ' active' : '');
      const done = sec.questions.every(function (q) { return I.isAnswered(q.id); });
      btn.innerHTML = '<span class="sec-done">' + (done ? '✓ ' : '') + '</span>' + I.esc(sec.title) + '<small style="opacity:.7;margin-left:6px">' + I.esc(sec.subtitle || '') + '</small>';
      btn.addEventListener('click', function () {
        if (S.currentSection === i) return;
        S.currentSection = i;
        if (audio) audio.pause();
        renderSectionTabs();
        renderSectionContent();
        refreshAudioUI();
      });
      box.appendChild(btn);
    });
  }

  function renderSectionContent() {
    const box = I.$id('sectionContent');
    const sec = S.test.sections[S.currentSection];
    if (!sec) return;
    let html = '<div class="panel-head"><h3 class="panel-title">' + I.esc(sec.title) + '</h3>' +
      '<span class="panel-sub">' + I.esc(sec.subtitle || '第 ' + firstQ(sec) + ' 题') + '</span></div>';
    if (sec.instructions) {
      html += '<div class="instruction-box"><div class="inst-title">Instructions</div>' + I.esc(sec.instructions) + '</div>';
    }
    html += '<div class="q-list" id="qList"></div>';
    box.innerHTML = html;

    const list = I.$id('qList');
    sec.questions.forEach(function (q) {
      const block = document.createElement('div');
      block.className = 'question-block';
      block.dataset.qid = q.id;
      const head = document.createElement('div');
      head.className = 'q-head';
      head.innerHTML = '<span class="q-number">第 ' + q.number + ' 题</span><span class="q-type-tag">' + I.typeLabel(q.type) + '</span>';
      const body = document.createElement('div');
      body.className = 'q-text';
      body.textContent = q.question;
      const ctl = I.buildQuestionControls(q);
      block.appendChild(head);
      block.appendChild(body);
      block.appendChild(ctl);
      list.appendChild(block);
    });
    // 已交卷状态下保持审查标记
    if (S.status === 'submitted') applyReview(list);
    // 重新应用高亮
    I.applyHighlights(box, 'sectionContent');
  }


  function renderAnswerSheet() {
    const box = I.$id('answerSheet');
    box.innerHTML = '';
    S.allQuestions.forEach(function (q) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'answer-row';
      row.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:8px 12px;border:1px solid var(--c-border);border-radius:var(--radius-sm);margin-bottom:6px;background:#fff;cursor:pointer;font-size:13.5px';
      const num = document.createElement('span');
      num.className = 'q-number';
      num.textContent = q.number;
      const val = document.createElement('span');
      val.style.cssText = 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      const v = I.getAnswer(q.id);
      val.textContent = v ? v : '（未作答）';
      val.style.color = v ? 'var(--c-green)' : 'var(--c-gray)';
      val.style.fontWeight = v ? '600' : 'normal';
      row.appendChild(num);
      row.appendChild(val);
      row.addEventListener('click', function () { jumpToQuestion(q.id); });
      box.appendChild(row);
    });
  }

  function firstQ(sec) {
    return sec.questions.length ? sec.questions[0].number + ' - ' + sec.questions[sec.questions.length - 1].number : '';
  }

  function renderNavigator() {
    const nav = I.$id('questionNav');
    nav.innerHTML = '';
    S.allQuestions.forEach(function (q) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qn' + (I.isAnswered(q.id) ? ' answered' : '');
      btn.textContent = q.number;
      btn.title = '第 ' + q.number + ' 题';
      btn.addEventListener('click', function () { jumpToQuestion(q.id); });
      nav.appendChild(btn);
    });
  }

  function jumpToQuestion(qid) {
    const q = S.allQuestions.find(function (x) { return x.id === qid; });
    if (!q) return;
    if (!practiceMode && q.sectionId !== S.test.sections[S.currentSection].id) {
      const idx = S.test.sections.findIndex(function (s) { return s.id === q.sectionId; });
      if (idx >= 0) {
        S.currentSection = idx;
        renderSectionTabs();
        renderSectionContent();
      }
    }
    I.highlightQuestion(qid);
  }

  function refreshAfterAnswer() {
    refreshStats();
    I.updateNavigator();
    renderAnswerSheet();
    if (!practiceMode) renderSectionTabs();
  }

  function refreshStats() {
    const total = S.allQuestions.length;
    const done = I.answeredCount();
    I.$id('statDone').textContent = done;
    I.$id('statLeft').textContent = total - done;
    I.$id('statTotal').textContent = total;
    I.$id('sideSectionInfo').textContent = S.test.sections[S.currentSection] ? S.test.sections[S.currentSection].title : '';
  }


  /* ---------------- 改错模式（全部题目 + 不即时对照） ---------------- */
  function onModeChange(mode) {
    if (!S.test) {
      I.setModeToggle('modeToggle', practiceMode ? 'practice' : 'exam');
      I.toast('请先加载试卷，再切换模式', 'warn');
      return;
    }
    const target = (mode === 'practice');
    if (target === practiceMode) return;
    practiceMode = target;
    S.practiceMode = practiceMode;
    practiceChecked = false;
    if (practiceMode) {
      // 进入改错模式：移除开始横幅、暂停计时
      const sb = document.getElementById('startBanner');
      if (sb) sb.remove();
      if (S.status === 'running') { wasRunning = true; I.pauseTimer(); } else { wasRunning = false; }
      renderPractice();
    } else {
      if (wasRunning && S.status !== 'submitted') I.startTimer();
      renderExam();
      refreshAfterAnswer();
    }
    updateModeBadge();
    I.updateTimerControls();
  }

  function renderExam() {
    I.$id('sectionTabs').style.display = '';
    renderSectionTabs();
    renderSectionContent();
  }

  function renderPractice() {
    practiceChecked = false;
    I.$id('sectionTabs').style.display = 'none';
    const box = I.$id('sectionContent');
    let html = '<div class="panel-head"><h3 class="panel-title">📝 改错模式 · 全部题目</h3>' +
      '<span class="panel-sub">不限时，自由阅读与作答，检查答案后再对照</span></div>';
    html += '<div class="practice-actions">' +
      '<button class="btn btn-accent" id="btnCheckPractice">📋 检查答案</button>' +
      '<button class="btn btn-ghost" id="btnResetPractice">🧹 清空作答</button>' +
      '<span style="font-size:12.5px;color:var(--c-text-light)">答案仅在你点击「检查答案」后显示（绿色=正确，红色=错误）</span></div>';
    html += '<div id="practiceList"></div>';
    box.innerHTML = html;
    const list = I.$id('practiceList');
    S.test.sections.forEach(function (sec) {
      const head = document.createElement('div');
      head.className = 'practice-section-head';
      head.innerHTML = '<h4>' + I.esc(sec.title) + '</h4><span>' + I.esc(sec.subtitle || '') + '</span>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-play="' + I.esc(sec.id) + '">▶ 播放本段音频</button>';
      list.appendChild(head);
      if (sec.instructions) {
        const inst = document.createElement('div');
        inst.className = 'instruction-box';
        inst.innerHTML = '<div class="inst-title">Instructions</div>' + I.esc(sec.instructions);
        list.appendChild(inst);
      }
      sec.questions.forEach(function (q) { appendPracticeBlock(list, q); });
    });
    list.querySelectorAll('[data-play]').forEach(function (b) {
      b.addEventListener('click', function () {
        const idx = S.test.sections.findIndex(function (s) { return s.id === b.dataset.play; });
        if (idx >= 0) {
          S.currentSection = idx;
          refreshAudioUI();
          playCurrentAudio();
        }
      });
    });
    I.$id('btnCheckPractice').addEventListener('click', checkPractice);
    I.$id('btnResetPractice').addEventListener('click', resetPractice);
    refreshStats();
    // 重新应用高亮
    I.applyHighlights(box, 'sectionContent');
  }

  function appendPracticeBlock(list, q) {
    const block = document.createElement('div');
    block.className = 'question-block';
    block.dataset.qid = q.id;
    const head = document.createElement('div');
    head.className = 'q-head';
    head.innerHTML = '<span class="q-number">第 ' + q.number + ' 题</span><span class="q-type-tag">' + I.typeLabel(q.type) + '</span>';
    const body = document.createElement('div');
    body.className = 'q-text';
    body.textContent = q.question;
    const ctl = I.buildQuestionControls(q);
    block.appendChild(head);
    block.appendChild(body);
    block.appendChild(ctl);
    list.appendChild(block);
  }

  function checkPractice() {
    const list = I.$id('practiceList');
    if (!list) return;
    if (practiceChecked) {
      renderPractice(); // 继续作答：重新渲染，恢复可作答
      return;
    }
    applyReview(list);
    practiceChecked = true;
    const btn = I.$id('btnCheckPractice');
    if (btn) btn.innerHTML = '↩️ 继续作答';
    I.toast('已对照答案：绿色=正确，红色=错误', 'success');
  }

  function resetPractice() {
    if (!window.confirm('确定清空所有答案吗？')) return;
    S.answers = {};
    I.saveProgress();
    renderPractice();
    refreshAfterAnswer();
    renderNavigator();
    I.toast('已清空全部作答', 'success');
  }

  function updateModeBadge() {
    const badge = I.$id('statusBadge');
    if (!badge) return;
    if (practiceMode) {
      badge.textContent = '改错模式';
      badge.className = 'status-badge warning';
    } else {
      I.updateTimerUI();
    }
    I.updateTimerControls();
  }

  function playCurrentAudio() {
    if (!audio || !audio.src) { I.toast('当前分段没有音频，请先上传', 'warn'); return; }
    audio.currentTime = 0;
    audio.play().catch(function () {});
    updatePlayBtn();
  }

  /* ---------------- 音频管理（可一次批量导入多段） ---------------- */
  function openAudioModal() {
    if (!S.test) { I.toast('请先加载听力试卷', 'warn'); return; }
    ensureAudioModal();
    renderAudioRows();
    document.getElementById('audioModal').style.display = 'flex';
  }

  function ensureAudioModal() {
    if (document.getElementById('audioModal')) return;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.id = 'audioModal';
    el.style.display = 'none';
    el.innerHTML = '' +
      '<div class="modal">' +
      '  <div class="modal-header"><h3>🎵 分段音频管理</h3><button class="modal-close" data-close-audio>×</button></div>' +
      '  <div class="modal-body">' +
      '    <div class="field">' +
      '      <label>批量导入：一次选择多段音频（如 4 段）。系统按文件名关键词（section1/s1/第1段/part1…）自动匹配分段，其余按选择顺序分配。</label>' +
      '      <label class="file-input-label">' +
      '        <span style="font-size:28px">📁</span>' +
      '        <span>点击选择多段音频文件</span>' +
      '        <input type="file" id="batchAudioInput" multiple accept="audio/*">' +
      '      </label>' +
      '    </div>' +
      '    <div id="audioSectionRows"></div>' +
      '    <div class="modal-foot">' +
      '      <button class="btn btn-ghost" data-close-audio>关闭</button>' +
      '      <button class="btn btn-primary" id="btnSaveAudioBank">💾 保存到题库（含音频）</button>' +
      '    </div>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('[data-close-audio]').addEventListener('click', function () { el.style.display = 'none'; });
    el.addEventListener('click', function (e) { if (e.target === el) el.style.display = 'none'; });
    el.querySelector('#batchAudioInput').addEventListener('change', function (e) {
      const files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      handleBatchAudio(files);
      e.target.value = '';
    });
    el.querySelector('#btnSaveAudioBank').addEventListener('click', function () {
      I.openTestBank('listening', { collectRecord: collectBankRecord, onLoad: onBankLoad });
      el.style.display = 'none';
    });
  }

  function renderAudioRows() {
    const rows = document.getElementById('audioSectionRows');
    if (!rows) return;
    rows.innerHTML = '';
    S.test.sections.forEach(function (sec, i) {
      const a = S.audioMap[sec.id];
      const row = document.createElement('div');
      row.className = 'audio-row';
      row.innerHTML = '' +
        '<span class="ar-title">' + I.esc(sec.title) + '</span>' +
        '<span class="ar-file' + (a ? ' has' : '') + '" id="arfile' + i + '">' + (a ? I.esc(a.name) : '（未设置）') + '</span>' +
        '<input type="file" accept="audio/*" data-sec="' + i + '" title="选择本段音频">' +
        (a ? '<button type="button" class="btn btn-sm btn-danger" data-remove="' + i + '">移除</button>' : '');
      row.querySelector('input[type=file]').addEventListener('change', function (e) {
        const f = e.target.files && e.target.files[0];
        if (f) { setSectionAudio(+this.dataset.sec, f); renderAudioRows(); }
        e.target.value = '';
      });
      const rm = row.querySelector('[data-remove]');
      if (rm) {
        rm.addEventListener('click', function () {
          delete S.audioMap[S.test.sections[+this.dataset.remove].id];
          renderAudioRows();
          refreshAudioUI();
        });
      }
      rows.appendChild(row);
    });
  }

  function setSectionAudio(sectionIdx, file) {
    const sec = S.test.sections[sectionIdx];
    if (!sec) return;
    const url = URL.createObjectURL(file);
    S.audioMap[sec.id] = { url: url, name: file.name, blob: file };
    if (S.currentSection === sectionIdx) {
      if (audio) { audio.src = url; audio.load(); }
      refreshAudioUI();
    }
  }

  function handleBatchAudio(files) {
    const sections = S.test.sections;
    if (!sections.length) return;
    const matched = new Array(sections.length).fill(null);
    const patterns = sections.map(function (_, i) {
      return new RegExp('(section\\s*' + (i + 1) + '|s\\s*' + (i + 1) + '(?![0-9])|第\\s*' + (i + 1) + '\\s*(段|部分)|part\\s*' + (i + 1) + '|\\b' + (i + 1) + '\\s*(段|部分))', 'i');
    });
    const unmatched = [];
    files.forEach(function (f) {
      let placed = false;
      for (let i = 0; i < sections.length; i++) {
        if (!matched[i] && patterns[i].test(f.name)) { matched[i] = f; placed = true; break; }
      }
      if (!placed) unmatched.push(f);
    });
    let ui = 0;
    for (let i = 0; i < sections.length && ui < unmatched.length; i++) {
      if (!matched[i]) matched[i] = unmatched[ui++];
    }
    let count = 0;
    matched.forEach(function (f, i) {
      if (f) { setSectionAudio(i, f); count++; }
    });
    I.toast('已分配 ' + count + ' 段音频（共 ' + sections.length + ' 段）', 'success');
    renderAudioRows();
    refreshAudioUI();
  }


  /* ---------------- 音频播放器 ---------------- */
  function initAudioUI() {
    const box = I.$id('audioPlayerBox');
    box.innerHTML = '';
    if (!S.test) return;
    box.innerHTML = '' +
      '<div class="audio-player" id="audioPlayer">' +
      '  <div class="audio-head">' +
      '    <span class="audio-title" id="audioTitle">当前分段音频</span>' +
      '    <span class="audio-file-name" id="audioFileName"></span>' +
      '  </div>' +
      '  <div class="audio-controls">' +
      '    <button class="audio-btn" id="btnPlayAudio">▶ 播放音频</button>' +
      '    <button class="audio-btn" id="btnReplayAudio" style="background:#5b6b8c">↺ 重播</button>' +
      '    <div class="audio-progress">' +
      '      <input type="range" id="seekBar" min="0" max="1000" value="0" step="1">' +
      '      <span class="audio-time" id="audioTime">00:00 / 00:00</span>' +
      '    </div>' +
      '    <label class="audio-btn" style="background:#5b6b8c;cursor:pointer;margin-left:auto">📁 上传本段音频<input type="file" id="audioFile" accept="audio/*" style="display:none"></label>' +
      '  </div>' +
      '</div>';
    if (!audio) {
      audio = new Audio();
      audio.addEventListener('timeupdate', onAudioTimeUpdate);
      audio.addEventListener('ended', function () {
        const btn = I.$id('btnPlayAudio');
        if (btn) btn.innerHTML = '▶ 播放音频';
        if (btn) btn.classList.remove('playing');
      });
    }
    I.$id('btnPlayAudio').addEventListener('click', togglePlay);
    I.$id('btnReplayAudio').addEventListener('click', function () {
      if (audio && audio.src) { audio.currentTime = 0; if (audio.paused) audio.play(); updatePlayBtn(); }
    });
    I.$id('seekBar').addEventListener('input', function () {
      if (audio && audio.duration) audio.currentTime = (this.value / 1000) * audio.duration;
    });
    I.$id('audioFile').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const sec = S.test.sections[S.currentSection];
      const url = URL.createObjectURL(file);
      S.audioMap[sec.id] = { url: url, name: file.name };
      audio.src = url;
      audio.load();
      audio.play().catch(function () {});
      updatePlayBtn();
      const fn = I.$id('audioFileName');
      if (fn) fn.textContent = '已上传：' + file.name;
      I.toast('已上传本段音频，正在播放', 'success');
      e.target.value = '';
    });
    refreshAudioUI();
  }

  function currentAudioSource() {
    const sec = S.test.sections[S.currentSection];
    if (!sec) return null;
    if (S.audioMap[sec.id]) return S.audioMap[sec.id].url;
    if (sec.audio_url) return sec.audio_url;
    return null;
  }

  let currentAudioSrc = null;
  function refreshAudioUI() {
    if (!audio) return;
    const sec = S.test.sections[S.currentSection];
    const src = currentAudioSource();
    const title = I.$id('audioTitle');
    const fn = I.$id('audioFileName');
    if (title) title.textContent = '▶ ' + sec.title + ' 音频';
    if (fn) fn.textContent = '';
    if (src) {
      if (currentAudioSrc !== src) {
        currentAudioSrc = src;
        audio.src = src;
        audio.load();
        if (S.status === 'running' && audioWasPlaying) { audio.play().catch(function () {}); }
      }
      if (S.audioMap[sec.id]) {
        const name = S.audioMap[sec.id].name;
        if (fn) fn.textContent = name ? '已上传：' + name : '已上传本地音频';
      } else if (sec.audio_url) {
        if (fn) fn.textContent = '来源：' + sec.audio_url;
      } else {
        if (fn) fn.textContent = '（未设置音频，可点击下方上传）';
      }
    } else {
      if (fn) fn.textContent = '（未设置音频，可点击下方上传）';
    }
  }

  function togglePlay() {
    if (!audio || !audio.src) {
      I.toast('当前分段没有音频，请上传音频文件', 'warn');
      return;
    }
    if (audio.paused) {
      audio.play().catch(function (err) { I.toast('无法播放音频：' + err.message, 'error'); });
    } else {
      audio.pause();
    }
    updatePlayBtn();
  }

  function updatePlayBtn() {
    const btn = I.$id('btnPlayAudio');
    if (!btn) return;
    btn.classList.toggle('playing', !audio.paused);
    btn.innerHTML = audio.paused ? '▶ 播放音频' : '⏸ 暂停音频';
  }

  function onAudioTimeUpdate() {
    const bar = I.$id('seekBar');
    const t = I.$id('audioTime');
    if (bar && audio.duration) bar.value = (audio.currentTime / audio.duration) * 1000;
    if (t) t.textContent = I.formatTime(audio.currentTime) + ' / ' + I.formatTime(audio.duration || 0);
  }

  let audioWasPlaying = false;
  function pauseAudio() {
    if (audio && !audio.paused) { audio.pause(); audioWasPlaying = true; updatePlayBtn(); }
  }


  /* ---------------- 开始横幅 / 交卷 / 审查 ---------------- */
  function showStartBanner() {
    const existing = document.getElementById('startBanner');
    if (existing) existing.remove();
    const box = I.$id('sectionContent');
    const overlay = document.createElement('div');
    overlay.id = 'startBanner';
    overlay.style.cssText = 'position:absolute;inset:0;background:rgba(255,255,255,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:50;border-radius:var(--radius);text-align:center;padding:20px';
    overlay.innerHTML = '<div style="font-size:56px">🎧</div>' +
      '<h2 style="margin:14px 0 6px;color:var(--c-primary)">准备开始听力考试</h2>' +
      '<p style="color:var(--c-text-light);max-width:420px;margin-bottom:18px">本测试共 ' + S.test.duration_minutes + ' 分钟。点击「开始考试」后计时开始，音频可播放多次用于练习。</p>' +
      '<button class="btn btn-accent" id="btnStartExam" style="font-size:16px;padding:12px 36px">▶ 开始考试</button>';
    const boxWrap = I.$id('mainPanel');
    boxWrap.style.position = 'relative';
    boxWrap.appendChild(overlay);
    I.$id('btnStartExam').addEventListener('click', function () {
      overlay.remove();
      I.startTimer();
      I.toast('考试开始，祝你好运！', 'success');
    });
  }

  function submitTest() {
    if (!S.test) { I.toast('请先导入题目', 'warn'); return; }
    if (S.status === 'submitted') return;
    const unanswered = S.allQuestions.length - I.answeredCount();
    const confirmMsg = unanswered > 0
      ? '还有 ' + unanswered + ' 题未作答，确定要交卷吗？'
      : '确定要交卷并查看成绩吗？';
    if (!window.confirm(confirmMsg)) return;
    pauseAudio();
    I.pauseTimer();
    S.status = 'submitted';
    I.saveProgress();
    markReview();
    I.showResults();
    I.toast('已交卷', 'success');
  }

  function applyReview(list) {
    if (!list) return;
    list.querySelectorAll('input, select').forEach(function (el) { el.disabled = true; });
    list.querySelectorAll('.question-block').forEach(function (block) {
      const qid = block.dataset.qid;
      const q = S.allQuestions.find(function (x) { return x.id === qid; });
      if (!q) return;
      const r = I.isCorrect(q);
      block.classList.add(r === true ? 'result-correct' : 'result-wrong');
      const line = document.createElement('div');
      line.className = 'correct-answer-line';
      const user = I.isAnswered(q.id) ? I.getAnswer(q.id) : '（未作答）';
      line.innerHTML = '正确答案：<b>' + I.esc(q.answer) + '</b>　你的答案：' +
        (r === true ? '<span class="your-answer-right">' : '<span class="your-answer-wrong">') + I.esc(user) + '</span>';
      block.appendChild(line);
    });
  }

  function markReview() {
    applyReview(I.$id('qList'));
    renderNavigator(); // 全部标绿已作答
  }

  function initAudioOnLoad() {
    if (!S.test) return;
    initAudioUI();
  }

  // 页面加载完成后初始化（若已有试卷则建立音频播放器）
  document.addEventListener('DOMContentLoaded', function () {
    init();
    if (S.test) { initAudioUI(); }
  });
})();

