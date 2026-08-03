/* =========================================================
   写作模块逻辑
   ========================================================= */
(function () {
  'use strict';
  const I = window.IELTS;
  const S = I.state;

  let practiceMode = false;
  let wasRunning = false;
  let originalWriteHTML = null;

  /* ---------------- 初始化 ---------------- */
  function init() {
    I.setModule('writing');
    originalWriteHTML = I.$id('writePanel').innerHTML;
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
      I.openTestBank('writing', { collectRecord: collectBankRecord, onLoad: onBankLoad });
    });

    const stored = I.getStoredTestData('writing');
    if (stored) {
      try { loadTest(stored, true); } catch (e) { console.error(e); }
    }
  }

  function collectBankRecord() {
    if (!S.test) return null;
    return { id: 'writing_' + S.test.id, title: S.test.title, data: S.test, audioFiles: {} };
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
        const raw = parseTextWriting(text);
        loadTest(raw, false);
        I.closeModal('importModal');
        I.toast('写作题目导入成功，共 ' + (raw.tasks || []).length + ' 个任务', 'success');
      } catch (e) { I.toast('解析失败：' + e.message, 'error'); }
    });
    I.$id('btnLoadSample').addEventListener('click', function () {
      try { loadTest(window.SAMPLE.writing, false); I.closeModal('importModal'); I.toast('已加载内置写作示例', 'success'); }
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

  /* 文本格式：## 标题 / ### Task 1 / ### Task 2 / 字数: 150 / 其余为题目正文 */
  function parseTextWriting(text) {
    const lines = String(text).split(/\r?\n/);
    const test = { id: 'writing_text_' + Date.now(), title: '文本导入写作测试', duration_minutes: 60, tasks: [] };
    let task = null, body = [];
    function flush() {
      if (task) {
        task.prompt = body.join('\n').trim();
        test.tasks.push(task);
        task = null; body = [];
      }
    }
    lines.forEach(function (raw) {
      const line = raw.trim();
      if (!line) return;
      if (/^##\s+/.test(line)) { test.title = line.replace(/^##\s+/, '').trim(); return; }
      if (/^###\s+/.test(line)) {
        flush();
        const title = line.replace(/^###\s+/, '').trim();
        task = { id: 'wt' + (test.tasks.length + 1), title: title, type: /task\s*1/i.test(title) ? 'task1' : 'task2', word_limit: 150, time_minutes: 20, prompt: '', chart_url: '', sample_answer: '' };
        return;
      }
      const wm = line.match(/^(字数|word\s*limit)\s*[:：]?\s*(\d+)/i);
      if (task && wm) { task.word_limit = +wm[2]; return; }
      if (task) { body.push(raw); }
    });
    flush();
    if (!test.tasks.length) throw new Error('未解析到任务。请使用 ### Task 1 / ### Task 2 标记分段。');
    return test;
  }

  /* ---------------- 标准化写作测试 ---------------- */
  function normalizeWritingTest(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('题目数据无效');
    const tasks = Array.isArray(raw.tasks) ? raw.tasks : (Array.isArray(raw.sections) ? raw.sections : []);
    if (!tasks.length) throw new Error('未找到 tasks 任务列表');
    const test = {
      id: raw.id || ('writing_' + Date.now()),
      title: raw.title || '自定义写作测试',
      duration_minutes: Number(raw.duration_minutes) || 60,
      tasks: []
    };
    tasks.forEach(function (t, i) {
      if (!t) return;
      test.tasks.push({
        id: t.id || ('w' + (i + 1)),
        title: t.title || ('Task ' + (i + 1)),
        type: t.type || (i === 0 ? 'task1' : 'task2'),
        prompt: t.prompt || '',
        chart_url: t.chart_url || '',
        word_limit: Number(t.word_limit) || (i === 0 ? 150 : 250),
        time_minutes: Number(t.time_minutes) || (i === 0 ? 20 : 40),
        sample_answer: t.sample_answer || ''
      });
    });
    S.test = test;
    S.module = 'writing';
    S.storageKey = 'ielts_writing_' + test.id;
    S.allQuestions = test.tasks.map(function (t) { return { id: t.id, number: t.type === 'task1' ? 1 : 2, type: 'writing', question: t.title, score: 1 }; });
    return test;
  }

  /* ---------------- 加载与渲染 ---------------- */
  function loadTest(raw, silent) {
    const test = normalizeWritingTest(raw);
    I.rememberTestData(test, 'writing');
    S.answers = {};
    S.highlights = {};
    S.currentTask = 0;
    S.status = 'idle';
    S.secondsLeft = test.duration_minutes * 60;
    if (S.timerHandle) { clearInterval(S.timerHandle); S.timerHandle = null; }

    const prog = I.loadProgress();
    if (prog && prog.status !== 'submitted') {
      S.answers = prog.answers || {};
      if (prog.highlights) S.highlights = prog.highlights;
      if (prog.currentTask != null) S.currentTask = prog.currentTask;
      if (prog.status === 'running') S.status = 'running';
      if (prog.secondsLeft != null) S.secondsLeft = prog.secondsLeft;
    }
    S.practiceMode = practiceMode;

    renderAll();
    I.$id('writePanel').style.display = 'block';
    if (practiceMode) { renderPractice(); }
    if (S.status === 'running') I.startTimer(); else I.updateTimerUI();
    if (!silent && !prog) showStartBanner();
  }

  function renderAll() {
    I.$id('testTitle').textContent = S.test.title;
    renderTaskTabs();
    renderTaskContent();
    renderTaskNav();
  }

  function renderTaskTabs() {
    const box = I.$id('taskTabs');
    box.innerHTML = '';
    S.test.tasks.forEach(function (task, i) {
      const btn = document.createElement('button');
      btn.className = 'task-tab' + (i === S.currentTask ? ' active' : '');
      const done = hasAnswer(task.id);
      btn.innerHTML = '<span class="task-status">' + (done ? '✓ ' : '') + '</span>' + I.esc(task.title) +
        '<small style="opacity:.7;margin-left:6px">' + I.esc(task.type === 'task1' ? '图表作文' : '议论文') + '</small>';
      btn.addEventListener('click', function () {
        if (i === S.currentTask) return;
        S.currentTask = i;
        renderTaskTabs();
        renderTaskContent();
        renderTaskNav();
      });
      box.appendChild(btn);
    });
  }

  function renderTaskContent() {
    const box = I.$id('taskContent');
    const task = S.test.tasks[S.currentTask];
    if (!task) return;
    let html = '<div class="panel-head"><h3 class="panel-title">📄 ' + I.esc(task.title) + '</h3>' +
      '<span class="panel-sub">建议用时 ' + task.time_minutes + ' 分钟 · 至少 ' + task.word_limit + ' 词</span></div>';
    if (task.chart_url) {
      html += '<div class="chart-box"><img src="' + I.esc(task.chart_url) + '" alt="图表" onerror="this.style.display=\'none\'"></div>';
    }
    html += '<div class="write-prompt"><div class="prompt-head">题目要求</div>' + I.esc(task.prompt).replace(/\n/g, '<br>') + '</div>';
    box.innerHTML = html;

    // 同步右侧作答区
    const ta = I.$id('answerText');
    if (ta) ta.value = S.answers[task.id] || '';
    const meta = I.$id('taskMeta');
    if (meta) meta.textContent = task.title + ' · 建议 ' + task.time_minutes + ' 分钟 · 至少 ' + task.word_limit + ' 词';
    updateWordCount();
    // 重新应用高亮
    I.applyHighlights(box, 'taskContent');
  }

  function renderTaskNav() {
    const nav = I.$id('taskNav');
    nav.innerHTML = '';
    S.test.tasks.forEach(function (task, i) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qn' + (hasAnswer(task.id) ? ' answered' : '');
      btn.textContent = task.type === 'task1' ? 'T1' : 'T2';
      btn.title = task.title;
      btn.addEventListener('click', function () {
        S.currentTask = i;
        renderTaskTabs();
        renderTaskContent();
        renderTaskNav();
      });
      nav.appendChild(btn);
    });
  }

  function hasAnswer(taskId) {
    const v = S.answers[taskId];
    return v && String(v).trim().length > 0;
  }

  function countWords(text) {
    const t = String(text || '');
    const cjk = t.match(/[\u4e00-\u9fff]/g);
    const cjkCount = cjk ? cjk.length : 0;
    const words = t.replace(/[\u4e00-\u9fff]/g, ' ').split(/\s+/).filter(Boolean).length;
    return cjkCount + words;
  }

  function updateWordCount() {
    const ta = I.$id('answerText');
    const task = S.test.tasks[S.currentTask];
    if (!ta || !task) return;
    const n = countWords(ta.value);
    const min = task.word_limit;
    let cls = 'wc-warn', tip = '距离目标还差 ' + (min - n) + ' 词';
    if (n === 0) { cls = ''; tip = '开始写作吧！'; }
    else if (n >= min) { cls = 'wc-ok'; tip = '已达到字数要求 ✓'; }
    const el = I.$id('wordCount');
    if (el) el.innerHTML = '当前字数：<b>' + n + '</b>（目标 ≥ ' + min + '）<span class="' + cls + '">' + tip + '</span>';
    const el2 = I.$id('wordCountExtra');
    if (el2) el2.textContent = '本文段字数：' + n;
  }



  /* ---------------- 改错模式（两个任务同屏 + 范文对照） ---------------- */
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
    if (practiceMode) {
      const sb = document.getElementById('startBanner');
      if (sb) sb.remove();
      if (S.status === 'running') { wasRunning = true; I.pauseTimer(); } else { wasRunning = false; }
      renderPractice();
    } else {
      if (wasRunning && S.status !== 'submitted') I.startTimer();
      renderExam();
    }
    updateModeBadge();
    I.updateTimerControls();
  }

  function renderExam() {
    // 恢复原写作面板结构
    const wp = I.$id('writePanel');
    wp.innerHTML = originalWriteHTML;
    I.$id('writePanel').style.display = 'block';
    I.$id('taskTabs').style.display = '';
    bindWritePanel();
    renderTaskTabs();
    renderTaskContent();
    renderTaskNav();
  }

  function renderPractice() {
    // 左栏：全部题目（两个任务同屏展示）
    I.$id('taskTabs').style.display = 'none';
    const tp = I.$id('taskContent');
    tp.innerHTML = '<div class="panel-head"><h3 class="panel-title">✍️ 改错模式 · 全部题目</h3>' +
      '<span class="panel-sub">不限时，两个任务同屏作答，点击「显示范文」对照</span></div>' +
      S.test.tasks.map(function (task) {
        let h = '<div class="write-task-block">';
        h += '<div class="panel-head" style="margin-bottom:6px"><b style="color:var(--c-primary);font-size:15px">' + I.esc(task.title) + '</b>' +
          '<span class="panel-sub">建议 ' + task.time_minutes + ' 分钟 · 至少 ' + task.word_limit + ' 词</span></div>';
        if (task.chart_url) h += '<div class="chart-box"><img src="' + I.esc(task.chart_url) + '" alt="图表" onerror="this.style.display=\'none\'"></div>';
        h += '<div class="write-prompt">' + I.esc(task.prompt).replace(/\n/g, '<br>') + '</div>';
        h += '<button type="button" class="btn btn-ghost btn-sm" data-sample="' + I.esc(task.id) + '" style="margin-top:10px">📖 显示范文</button>';
        h += '<div class="sample-answer-box" data-samplebox="' + I.esc(task.id) + '" style="display:none">' + I.esc(task.sample_answer || '（本题暂无范文）') + '</div>';
        h += '</div>';
        return h;
      }).join('');
    tp.querySelectorAll('[data-sample]').forEach(function (b) {
      b.addEventListener('click', function () {
        const box = tp.querySelector('[data-samplebox="' + b.dataset.sample + '"]');
        if (!box) return;
        const show = box.style.display === 'none';
        box.style.display = show ? 'block' : 'none';
        b.innerHTML = show ? '🙈 隐藏范文' : '📖 显示范文';
      });
    });
    // 重新应用高亮
    I.applyHighlights(tp, 'taskContent');

    // 右栏：两个作答区同屏
    const wp = I.$id('writePanel');
    wp.style.display = 'block';
    wp.innerHTML = '<div class="panel-head"><h3 class="panel-title">📝 全部作答区</h3>' +
      '<span class="panel-sub">自动保存到当前试卷进度</span></div>' +
      '<div class="practice-actions">' +
      '<button class="btn btn-ghost btn-sm" id="btnResetWritePractice">🧹 清空作答</button></div>' +
      '<div id="practiceWriteArea"></div>';
    const area = I.$id('practiceWriteArea');
    S.test.tasks.forEach(function (task, i) {
      const b = document.createElement('div');
      b.className = 'write-task-block';
      b.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px">' +
        '<b>' + I.esc(task.title) + '</b><span class="word-count" id="wcP' + i + '"></span></div>';
      const ta = document.createElement('textarea');
      ta.id = 'practiceText' + i;
      ta.placeholder = '在此输入你的作答…';
      ta.value = S.answers[task.id] || '';
      ta.addEventListener('input', function () {
        I.setAnswer(task.id, ta.value);
        updatePracticeWC(i);
      });
      b.appendChild(ta);
      area.appendChild(b);
    });
    S.test.tasks.forEach(function (_, i) { updatePracticeWC(i); });
    I.$id('btnResetWritePractice').addEventListener('click', function () {
      if (!window.confirm('确定清空两个任务的作答吗？')) return;
      S.test.tasks.forEach(function (t) { S.answers[t.id] = ''; });
      I.saveProgress();
      renderPractice();
      I.toast('已清空', 'success');
    });
  }

  function updatePracticeWC(i) {
    const task = S.test.tasks[i];
    const ta = I.$id('practiceText' + i);
    const el = I.$id('wcP' + i);
    if (!ta || !task || !el) return;
    const n = countWords(ta.value);
    const min = task.word_limit;
    el.innerHTML = '字数 <b>' + n + '</b> / 目标 ≥ ' + min + '　' +
      (n >= min ? '<span class="wc-ok">✓ 达标</span>' : '<span class="wc-warn">还差 ' + (min - n) + ' 词</span>');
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

  /* ---------------- 开始横幅 / 交卷 ---------------- */
  function showStartBanner() {
    const existing = document.getElementById('startBanner');
    if (existing) existing.remove();
    const wrap = I.$id('taskPanel');
    const overlay = document.createElement('div');
    overlay.id = 'startBanner';
    overlay.style.cssText = 'position:absolute;inset:0;background:rgba(255,255,255,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:50;border-radius:var(--radius);text-align:center;padding:20px';
    overlay.innerHTML = '<div style="font-size:56px">✍️</div>' +
      '<h2 style="margin:14px 0 6px;color:var(--c-primary)">准备开始写作考试</h2>' +
      '<p style="color:var(--c-text-light);max-width:420px;margin-bottom:18px">本测试共 ' + S.test.duration_minutes + ' 分钟。Task 1 建议 20 分钟，Task 2 建议 40 分钟。</p>' +
      '<button class="btn btn-accent" id="btnStartExam" style="font-size:16px;padding:12px 36px">▶ 开始考试</button>';
    wrap.style.position = 'relative';
    wrap.appendChild(overlay);
    I.$id('btnStartExam').addEventListener('click', function () {
      overlay.remove();
      I.startTimer();
      I.toast('考试开始，祝你好运！', 'success');
    });
  }

  function saveCurrentAnswer() {
    const ta = I.$id('answerText');
    const task = S.test.tasks[S.currentTask];
    if (!ta || !task) return;
    I.setAnswer(task.id, ta.value);
    I.saveProgress();
    renderTaskTabs();
    renderTaskNav();
    updateWordCount();
  }

  function submitTest() {
    if (!S.test) { I.toast('请先导入题目', 'warn'); return; }
    if (S.status === 'submitted') return;
    if (practiceMode) {
      // 改错模式：先保存两个作答区
      S.test.tasks.forEach(function (t, i) {
        const ta = I.$id('practiceText' + i);
        if (ta) I.setAnswer(t.id, ta.value);
      });
    } else {
      saveCurrentAnswer();
    }
    const unfinished = S.test.tasks.filter(function (t) { return !hasAnswer(t.id); }).length;
    const confirmMsg = unfinished > 0
      ? '还有 ' + unfinished + ' 个任务未完成，确定要交卷吗？'
      : '确定要交卷并查看范文吗？';
    if (!window.confirm(confirmMsg)) return;
    I.pauseTimer();
    S.status = 'submitted';
    I.saveProgress();
    const at = I.$id('answerText');
    if (at) at.disabled = true;
    I.showResults();
    I.toast('已交卷', 'success');
  }

  /* ---------------- 绑定答题区事件 ---------------- */
  function bindWritePanel() {
    const ta = I.$id('answerText');
    if (!ta) return;
    ta.addEventListener('input', function () {
      const task = S.test.tasks[S.currentTask];
      if (task) I.setAnswer(task.id, ta.value);
      updateWordCount();
      renderTaskTabs();
      renderTaskNav();
    });
    I.$id('btnSaveAnswer').addEventListener('click', function () {
      saveCurrentAnswer();
      I.toast('本题答案已保存', 'success');
    });
    I.$id('btnClearAnswer').addEventListener('click', function () {
      const task = S.test.tasks[S.currentTask];
      if (task && window.confirm('确定清空本题作答内容吗？')) {
        ta.value = '';
        I.setAnswer(task.id, '');
        updateWordCount();
        renderTaskTabs();
        renderTaskNav();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindWritePanel();
    init();
  });
})();

