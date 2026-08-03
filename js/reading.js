/* =========================================================
   阅读模块逻辑
   ========================================================= */
(function () {
  'use strict';
  const I = window.IELTS;
  const S = I.state;

  let practiceMode = false;
  let wasRunning = false;
  let practiceChecked = false;

  /* ---------------- 初始化 ---------------- */
  function init() {
    I.setModule('reading');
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
      I.openTestBank('reading', { collectRecord: collectBankRecord, onLoad: onBankLoad });
    });

    const stored = I.getStoredTestData('reading');
    if (stored) {
      try { loadTest(stored, true); } catch (e) { console.error(e); }
    }
  }

  function collectBankRecord() {
    if (!S.test) return null;
    return { id: 'reading_' + S.test.id, title: S.test.title, data: S.test, audioFiles: {} };
  }

  function onBankLoad(rec) {
    loadTest(rec.data, false);
    I.toast('已载入「' + rec.title + '」', 'success');
  }

  function bindTopButtons() {
    I.$id('btnImport').addEventListener('click', function () { I.openModal('importModal'); });
    I.$id('btnSave').addEventListener('click', function () {
      I.saveProgress(); I.toast('进度已保存到本地浏览器', 'success');
    });
    I.$id('btnSubmit').addEventListener('click', submitTest);
  }

  function bindImportModal() {
    I.$id('btnParseJson').addEventListener('click', function () {
      const text = I.$id('jsonText').value.trim();
      if (!text) { I.toast('请先粘贴 JSON 内容或上传文件', 'warn'); return; }
      try { loadTest(JSON.parse(text), false); I.closeModal('importModal'); I.toast('导入成功', 'success'); }
      catch (e) { I.toast('解析失败：' + e.message, 'error'); }
    });
    I.$id('btnParseText').addEventListener('click', function () {
      const text = I.$id('textInput').value.trim();
      if (!text) { I.toast('请先粘贴题目文本', 'warn'); return; }
      try {
        const raw = I.parseText(text, 'reading');
        // 文本导入的说明文字作为阅读原文
        (raw.sections || []).forEach(function (sec) {
          if (!sec.passage && sec.instructions) sec.passage = sec.instructions;
        });
        loadTest(raw, false);
        I.closeModal('importModal');
        I.toast('文本题目导入成功，共 ' + I.getAllQuestions().length + ' 题', 'success');
      } catch (e) { I.toast('解析失败：' + e.message, 'error'); }
    });
    I.$id('btnLoadSample').addEventListener('click', function () {
      try { loadTest(window.SAMPLE.reading, false); I.closeModal('importModal'); I.toast('已加载内置阅读示例', 'success'); }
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

  /* ---------------- 加载与渲染 ---------------- */
  function loadTest(raw, silent) {
    const test = I.normalizeTest(raw, 'reading');
    const errors = I.validateTest(test);
    if (errors.length) {
      I.toast('题目数据不完整：' + errors[0], 'error');
      throw new Error(errors.join('; '));
    }
    I.rememberTestData(test, 'reading');
    S.answers = {};
    S.highlights = {};
    S.currentSection = 0;
    S.status = 'idle';
    S.secondsLeft = test.duration_minutes * 60;
    if (S.timerHandle) { clearInterval(S.timerHandle); S.timerHandle = null; }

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
    if (practiceMode) { renderPractice(); }
    if (S.status === 'running') I.startTimer(); else I.updateTimerUI();
    if (!silent && !prog) showStartBanner();
    S.onAnswerChange = refreshAfterAnswer;
  }

  function renderAll() {
    I.$id('testTitle').textContent = S.test.title;
    renderPassagePanel();
    renderQuestionPanel();
    renderNavigator();
  }

  function renderPassagePanel() {
    const box = I.$id('passageContent');
    const sec = S.test.sections[S.currentSection];
    if (!sec) return;

    // 分段页签
    let html = '<div class="section-tabs">';
    S.test.sections.forEach(function (s, i) {
      const done = s.questions.every(function (q) { return I.isAnswered(q.id); });
      html += '<button class="section-tab' + (i === S.currentSection ? ' active' : '') + '" data-sec="' + i + '">' +
        '<span class="sec-done">' + (done ? '✓ ' : '') + '</span>' + I.esc(s.title) + '</button>';
    });
    html += '</div>';

    // 原文
    html += '<div class="passage-title">' + I.esc(sec.title) + '</div>';
    if (sec.subtitle) html += '<div class="passage-meta">' + I.esc(sec.subtitle) + '</div>';
    if (sec.passage) {
      const paragraphs = String(sec.passage).split(/\n{2,}/);
      html += '<div class="passage-content">' + paragraphs.map(function (p) {
        const sub = p.split(/\n/);
        return '<p>' + I.esc(sub.join('<br>')) + '</p>';
      }).join('') + '</div>';
    } else {
      html += '<div class="instruction-box"><div class="inst-title">Instructions</div>' + I.esc(sec.instructions || '本篇暂无原文') + '</div>';
    }
    box.innerHTML = html;

    box.querySelectorAll('.section-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        const idx = +tab.dataset.sec;
        if (idx === S.currentSection) return;
        S.currentSection = idx;
        renderPassagePanel();
        renderQuestionPanel();
        renderNavigator();
      });
    });
    // 重新应用高亮
    I.applyHighlights(box, 'passageContent');
  }

  function renderQuestionPanel() {
    const box = I.$id('questionList');
    const sec = S.test.sections[S.currentSection];
    if (!sec) return;
    let html = '<div class="panel-head"><h3 class="panel-title">📝 题目区 · ' + I.esc(sec.title) + '</h3>' +
      '<span class="panel-sub">' + I.esc(sec.subtitle || '') + '</span></div>';
    if (sec.instructions) {
      html += '<div class="instruction-box"><div class="inst-title">Instructions</div>' + I.esc(sec.instructions) + '</div>';
    }
    html += '<div id="rqList"></div>';
    box.innerHTML = html;

    const list = I.$id('rqList');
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
    I.applyHighlights(box, 'questionList');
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
        renderPassagePanel();
        renderQuestionPanel();
        renderNavigator();
      }
    }
    I.highlightQuestion(qid);
  }

  function refreshAfterAnswer() {
    I.updateNavigator();
    renderPassagePanel();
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
    renderPassagePanel();
    renderQuestionPanel();
  }

  function passageHTML(sec) {
    let html = '<div class="passage-title">' + I.esc(sec.title) + '</div>';
    if (sec.subtitle) html += '<div class="passage-meta">' + I.esc(sec.subtitle) + '</div>';
    if (sec.passage) {
      const paragraphs = String(sec.passage).split(/\n{2,}/);
      html += '<div class="passage-content">' + paragraphs.map(function (p) {
        return '<p>' + I.esc(p.split(/\n/).join('<br>')) + '</p>';
      }).join('') + '</div>';
    } else {
      html += '<div class="instruction-box"><div class="inst-title">Instructions</div>' + I.esc(sec.instructions || '本篇暂无原文') + '</div>';
    }
    return html;
  }

  function renderPractice() {
    practiceChecked = false;
    // 左栏：全部原文
    const pb = I.$id('passageContent');
    pb.innerHTML = '<div class="panel-head"><h3 class="panel-title">📖 改错模式 · 全部原文</h3>' +
      '<span class="panel-sub">不限时，自由阅读与作答</span></div>' +
      S.test.sections.map(passageHTML).join('<hr class="panel-divider">');
    // 右栏：全部题目
    const qb = I.$id('questionList');
    qb.innerHTML = '<div class="panel-head"><h3 class="panel-title">📝 全部题目</h3></div>' +
      '<div class="practice-actions">' +
      '<button class="btn btn-accent" id="btnCheckPractice">📋 检查答案</button>' +
      '<button class="btn btn-ghost" id="btnResetPractice">🧹 清空作答</button>' +
      '<span style="font-size:12.5px;color:var(--c-text-light)">答案仅在你点击「检查答案」后显示（绿色=正确，红色=错误）</span></div>' +
      '<div id="rqList"></div>';
    const list = I.$id('rqList');
    S.test.sections.forEach(function (sec) {
      const head = document.createElement('div');
      head.className = 'practice-section-head';
      head.innerHTML = '<h4>' + I.esc(sec.title) + '</h4><span>' + I.esc(sec.subtitle || '') + '</span>';
      list.appendChild(head);
      if (sec.instructions) {
        const inst = document.createElement('div');
        inst.className = 'instruction-box';
        inst.innerHTML = '<div class="inst-title">Instructions</div>' + I.esc(sec.instructions);
        list.appendChild(inst);
      }
      sec.questions.forEach(function (q) {
        const block = document.createElement('div');
        block.className = 'question-block';
        block.dataset.qid = q.id;
        const head2 = document.createElement('div');
        head2.className = 'q-head';
        head2.innerHTML = '<span class="q-number">第 ' + q.number + ' 题</span><span class="q-type-tag">' + I.typeLabel(q.type) + '</span>';
        const body = document.createElement('div');
        body.className = 'q-text';
        body.textContent = q.question;
        block.appendChild(head2);
        block.appendChild(body);
        block.appendChild(I.buildQuestionControls(q));
        list.appendChild(block);
      });
    });
    I.$id('btnCheckPractice').addEventListener('click', checkPractice);
    I.$id('btnResetPractice').addEventListener('click', resetPractice);
    // 重新应用高亮
    I.applyHighlights(pb, 'passageContent');
    I.applyHighlights(qb, 'questionList');
  }

  function checkPractice() {
    const list = I.$id('rqList');
    if (!list) return;
    if (practiceChecked) { renderPractice(); return; }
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

  /* ---------------- 开始横幅 / 交卷 / 审查 ---------------- */
  function showStartBanner() {
    const existing = document.getElementById('startBanner');
    if (existing) existing.remove();
    const wrap = I.$id('questionPanel');
    const overlay = document.createElement('div');
    overlay.id = 'startBanner';
    overlay.style.cssText = 'position:absolute;inset:0;background:rgba(255,255,255,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:50;border-radius:var(--radius);text-align:center;padding:20px';
    overlay.innerHTML = '<div style="font-size:56px">📖</div>' +
      '<h2 style="margin:14px 0 6px;color:var(--c-primary)">准备开始阅读考试</h2>' +
      '<p style="color:var(--c-text-light);max-width:420px;margin-bottom:18px">本测试共 ' + S.test.duration_minutes + ' 分钟。点击「开始考试」后计时开始。</p>' +
      '<button class="btn btn-accent" id="btnStartExam" style="font-size:16px;padding:12px 36px">▶ 开始考试</button>';
    wrap.style.position = 'relative';
    wrap.appendChild(overlay);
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
    applyReview(I.$id('rqList'));
    renderNavigator();
  }

  document.addEventListener('DOMContentLoaded', init);
})();

