/* =========================================================
   IELTS 机考模拟系统 - 核心引擎 common.js
   功能：题目数据标准化/校验、文本导入解析、计时器、
   答题状态管理、自动批改、结果分析、本地存储
   ========================================================= */
(function () {
  'use strict';

  const MODULE_CONFIG = {
    listening: { defaultDuration: 40, title: '听力 Listening', maxScore: 40 },
    reading:   { defaultDuration: 60, title: '阅读 Reading',   maxScore: 40 },
    writing:   { defaultDuration: 60, title: '写作 Writing',   maxScore: 0 }
  };

  const QTYPE = {
    MULTIPLE_CHOICE: 'multiple_choice',
    MULTIPLE_MULTI:  'multiple_multi',
    FILL_BLANK:      'fill_blank',
    SHORT_ANSWER:    'short_answer',
    TFNG:            'true_false_not_given',
    YNNG:            'yes_no_not_given',
    MATCHING:        'matching'
  };

  const QTYPE_LABEL = {
    multiple_choice:       '单选题',
    multiple_multi:        '多选题',
    fill_blank:            '填空',
    short_answer:          '简答',
    true_false_not_given:  'TRUE / FALSE / NOT GIVEN',
    yes_no_not_given:      'YES / NO / NOT GIVEN',
    matching:              '匹配题'
  };

  const state = {
    module: null,          // 'listening' | 'reading' | 'writing'
    test: null,            // 标准化后的测试数据
    answers: {},           // qid -> value
    status: 'idle',        // idle | running | paused | submitted
    secondsLeft: 0,
    timerHandle: null,
    currentSection: 0,     // listening/reading 当前分段索引
    currentTask: 0,        // writing 当前任务索引
    audioMap: {},          // sectionId -> blobUrl
    storageKey: null,
    allQuestions: [],      // 标准化后的扁平题目列表（含 sectionId）
    onAnswerChange: null,  // 外部回调：答题变化时刷新统计
    practiceMode: false,   // 改错模式（练习）标记
    highlights: {}         // 容器 id -> [{ text, color }] 高亮记录
  };

  /* ---------------- 基础工具 ---------------- */
  function $id(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function toast(message, type) {
    let wrap = document.querySelector('.toast-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = message;
    wrap.appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2600);
    setTimeout(function () { t.remove(); }, 3000);
  }
  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function normalizeAnswer(v) {
    return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ')
      .replace(/[.,;:!?'"，。；：！？、~\-_]/g, '');
  }
  function splitAcceptable(answer) {
    return String(answer || '').split('|').map(function (a) { return a.trim(); }).filter(Boolean);
  }

  /* ---------------- 数据标准化 ---------------- */
  function normalizeTest(raw, module) {
    const cfg = MODULE_CONFIG[module];
    if (!raw || typeof raw !== 'object') throw new Error('题目数据无效，请检查 JSON 格式');
    const test = {
      id: raw.id || (module + '_custom_' + Date.now()),
      title: raw.title || '自定义测试',
      duration_minutes: Number(raw.duration_minutes) || cfg.defaultDuration,
      sections: []
    };
    const srcSections = Array.isArray(raw.sections) && raw.sections.length ? raw.sections : [raw];
    let globalNum = 0;
    srcSections.forEach(function (sec, si) {
      if (!sec || typeof sec !== 'object') return;
      const section = {
        id: sec.id || 's' + (si + 1),
        title: sec.title || ('Section ' + (si + 1)),
        subtitle: sec.subtitle || '',
        instructions: sec.instructions || '',
        passage: sec.passage || '',
        audio_url: sec.audio_url || '',
        chart_url: sec.chart_url || '',
        questions: []
      };
      const secQ = Array.isArray(sec.questions) ? sec.questions : [];
      secQ.forEach(function (q, qi) {
        if (!q || typeof q !== 'object') return;
        // 展开匹配题：每个匹配项独立成为一道题
        if (q.type === QTYPE.MATCHING && Array.isArray(q.items)) {
          q.items.forEach(function (item, ii) {
            globalNum++;
            section.questions.push({
              id: item.id || ((q.id || ('q' + (si + 1) + '_' + (qi + 1))) + '_' + (ii + 1)),
              number: globalNum,
              type: QTYPE.MATCHING,
              question: item.text || '',
              options: q.options || [],
              answer: item.answer || '',
              score: Number(item.score) || Number(q.score) || 1,
              explanation: q.explanation || '',
              group_title: q.question || '',
              group_id: q.id || null
            });
          });
          return;
        }
        globalNum++;
        let type = q.type;
        if (!type || type === 'text' || type === 'input') {
          type = Array.isArray(q.options) && q.options.length ? QTYPE.MULTIPLE_CHOICE : QTYPE.FILL_BLANK;
        }
        if (type === 'multiple_choice' && q.multi) type = QTYPE.MULTIPLE_MULTI;
        if (type === 'true_false' || type === 'tfng') type = QTYPE.TFNG;
        if (type === 'yes_no' || type === 'ynng') type = QTYPE.YNNG;
        section.questions.push({
          id: q.id || ('q' + globalNum),
          number: globalNum,
          type: type,
          question: q.question || ('第 ' + globalNum + ' 题'),
          options: Array.isArray(q.options) ? q.options : [],
          answer: q.answer != null ? q.answer : '',
          score: Number(q.score) || 1,
          explanation: q.explanation || ''
        });
      });
      test.sections.push(section);
    });
    if (!test.sections.length) throw new Error('未找到任何题目（sections.questions 为空）');
    // 扁平化
    state.allQuestions = [];
    test.sections.forEach(function (sec) {
      sec.questions.forEach(function (q) { q.sectionId = sec.id; state.allQuestions.push(q); });
    });
    state.test = test;
    state.module = module;
    state.storageKey = 'ielts_' + module + '_' + test.id;
    return test;
  }

  function validateTest(test) {
    const errors = [];
    if (!test.sections || !test.sections.length) errors.push('没有找到 sections 分段');
    test.sections.forEach(function (sec, si) {
      if (!sec.questions || !sec.questions.length) errors.push('分段「' + (sec.title || si + 1) + '」没有题目');
      sec.questions.forEach(function (q) {
        if (q.type === QTYPE.MULTIPLE_CHOICE || q.type === QTYPE.MULTIPLE_MULTI || q.type === QTYPE.MATCHING) {
          if (!q.options || !q.options.length) errors.push('第 ' + q.number + ' 题为选择题但缺少 options 选项');
        }
        if (q.answer == null || q.answer === '') errors.push('第 ' + q.number + ' 题缺少答案（answer）');
      });
    });
    return errors;
  }


  /* ---------------- 文本导入解析 ---------------- */
  // 支持格式：
  //   ## 测试标题
  //   时长: 40分钟
  //   音频: https://example.com/audio.mp3    (听力，作用于当前段)
  //   ### Section 1 - Questions 1-5
  //   段落说明文字...
  //   1. 题目内容
  //   A) 选项A
  //   B) 选项B
  //   答案: B
  //   2. 填空题 ____
  //   答案: library
  //   TRUE/FALSE/NOT GIVEN 与 YES/NO/NOT GIVEN 会自动识别
  function parseText(text, module) {
    const lines = String(text).split(/\r?\n/);
    const test = { id: module + '_text_' + Date.now(), title: '文本导入测试', duration_minutes: MODULE_CONFIG[module].defaultDuration, sections: [] };
    let section = null, question = null, pendingAudio = '';
    const instructions = [];

    function flushSection() {
      if (section) {
        section.instructions = instructions.join('\n').trim();
        test.sections.push(section);
        section = null;
      }
      instructions.length = 0;
    }
    function flushQuestion() {
      if (!question) return;
      if (!section) {
        section = { id: 's' + (test.sections.length + 1), title: 'Section 1', instructions: '', questions: [] };
        if (pendingAudio) { section.audio_url = pendingAudio; pendingAudio = ''; }
      }
      if (!question.options) delete question.options;
      // 推断题型
      if (question.type === 'fill_blank') {
        const qText = question.question + ' ' + question.answer;
        if (/\bTRUE\b|\bFALSE\b|\bNOT GIVEN\b|T\/F|F\/T/i.test(qText)) question.type = QTYPE.TFNG;
        else if (/\bYES\b|\bNO\b|\bNOT GIVEN\b|Y\/N|N\/Y/i.test(qText)) question.type = QTYPE.YNNG;
        else if (/____|___|___|______|_____/i.test(question.question)) question.type = QTYPE.FILL_BLANK;
        else question.type = QTYPE.SHORT_ANSWER;
      }
      if (question.type === QTYPE.TFNG) {
        question.options = ['TRUE', 'FALSE', 'NOT GIVEN'];
        if (!/\bTRUE\b|\bFALSE\b|\bNOT GIVEN\b/i.test(question.answer.toUpperCase())) question.answer = question.answer.toUpperCase().replace(/^T$/, 'TRUE').replace(/^F$/, 'FALSE').replace(/^NG$/, 'NOT GIVEN').replace(/^N$/, 'NOT GIVEN');
      }
      if (question.type === QTYPE.YNNG) {
        question.options = ['YES', 'NO', 'NOT GIVEN'];
      }
      if (!section) return;
      section.questions.push(question);
      question = null;
    }

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const line = raw.trim();
      if (!line) continue;

      // 标题
      if (/^#{2,3}\s+/.test(line)) {
        if (/^###/.test(line)) {
          flushQuestion(); flushSection();
          const m = line.match(/^###\s+(.*)$/);
          section = { id: 's' + (test.sections.length + 1), title: m[1].trim(), instructions: '', questions: [] };
          if (pendingAudio) { section.audio_url = pendingAudio; pendingAudio = ''; }
        } else {
          test.title = line.replace(/^#{2,3}\s+/, '').trim();
        }
        continue;
      }
      // 时长
      const dm = line.match(/^(时长|时间|duration)\s*[:：]?\s*(\d+)\s*(分钟|min|minute)/i);
      if (dm) { test.duration_minutes = +dm[2]; continue; }
      // 音频
      const am = line.match(/^(音频|audio)\s*[:：]\s*(\S+)/i);
      if (am) { pendingAudio = am[2]; if (section) section.audio_url = pendingAudio; continue; }
      // 题目编号
      const qm = line.match(/^(\d{1,3})\s*[.、．）\)]\s*(.*)$/);
      if (qm) {
        flushQuestion();
        question = { id: 'q' + qm[1], number: +qm[1], type: 'fill_blank', question: qm[2], answer: '' };
        continue;
      }
      // 选项行
      const om = line.match(/^([A-H])\s*[.、．)）:：]\s*(.*)$/);
      if (question && om) {
        question.type = QTYPE.MULTIPLE_CHOICE;
        question.options = question.options || [];
        question.options.push(om[1] + '. ' + om[2]);
        continue;
      }
      // 答案行
      const am2 = line.match(/^(答案|answer|Answer|ANSWER)\s*[:：]\s*(.+)$/);
      if (question && am2) { question.answer = am2[2].trim(); continue; }
      // 分段说明 / 题目补充文本
      if (section && !question) { instructions.push(line); continue; }
      if (question) { question.question = question.question ? question.question + ' ' + line : line; continue; }
    }
    flushQuestion(); flushSection();
    if (!test.sections.length) {
      // 没有 ### 分段时，把全部题目放入单个 section
      throw new Error('未解析到任何题目。请使用 ### Section 1 标记分段，并用「1. 题目」编号题目。');
    }
    return test;
  }


  /* ---------------- 答题状态 ---------------- */
  function setAnswer(qid, value) {
    if (state.status === 'submitted') return;
    if (value === '' || value == null || value === undefined) {
      delete state.answers[qid];
    } else {
      state.answers[qid] = value;
    }
    saveProgress();
    if (state.onAnswerChange) state.onAnswerChange(qid);
  }
  function getAnswer(qid) { return state.answers[qid]; }
  function isAnswered(qid) {
    const v = state.answers[qid];
    return v !== undefined && v !== null && String(v).trim() !== '';
  }
  function answeredCount() {
    let n = 0;
    state.allQuestions.forEach(function (q) { if (isAnswered(q.id)) n++; });
    return n;
  }
  function saveProgress() {
    try {
      if (!state.storageKey) return;
      const payload = {
        answers: state.answers,
        secondsLeft: state.secondsLeft,
        status: state.status,
        currentSection: state.currentSection,
        currentTask: state.currentTask,
        highlights: state.highlights
      };
      localStorage.setItem(state.storageKey, JSON.stringify(payload));
    } catch (e) { /* ignore quota */ }
  }
  function loadProgress() {
    try {
      if (!state.storageKey) return null;
      const raw = localStorage.getItem(state.storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function clearProgress() {
    try { if (state.storageKey) localStorage.removeItem(state.storageKey); } catch (e) {}
  }

  /* ---------------- 计时器 ---------------- */
  function startTimer() {
    if (state.status === 'running') return;
    if (state.status !== 'paused') state.secondsLeft = state.test.duration_minutes * 60;
    state.status = 'running';
    updateTimerUI();
    if (state.timerHandle) clearInterval(state.timerHandle);
    state.timerHandle = setInterval(tick, 1000);
  }
  function startTimerWith(seconds) {
    if (!state.test) return;
    state.secondsLeft = Math.max(0, Math.floor(seconds));
    state.status = 'paused';   // 让 startTimer 保留自定义秒数
    startTimer();
  }
  function pauseTimer() {
    if (state.status !== 'running') return;
    state.status = 'paused';
    if (state.timerHandle) { clearInterval(state.timerHandle); state.timerHandle = null; }
    updateTimerUI();
  }
  function resetTimer() {
    if (state.timerHandle) { clearInterval(state.timerHandle); state.timerHandle = null; }
    state.secondsLeft = state.test ? state.test.duration_minutes * 60 : 0;
    state.status = 'idle';
    updateTimerUI();
    saveProgress();
  }
  function tick() {
    state.secondsLeft--;
    if (state.secondsLeft <= 0) {
      state.secondsLeft = 0;
      pauseTimer();
      if (state.onTimeUp) state.onTimeUp();
      return;
    }
    updateTimerUI();
  }
  function updateTimerUI() {
    const el = $id('timer');
    if (!el) return;
    el.textContent = formatTime(state.secondsLeft);
    el.classList.remove('warning', 'danger');
    const total = (state.test ? state.test.duration_minutes : 0) * 60;
    const ratio = total ? state.secondsLeft / total : 1;
    if (ratio <= 0.15) el.classList.add('danger');
    else if (ratio <= 0.3) el.classList.add('warning');
    const badge = $id('statusBadge');
    if (badge) {
      const labels = { idle: '未开始', running: '考试中', paused: '已暂停', submitted: '已交卷' };
      badge.textContent = labels[state.status] || '';
      badge.className = 'status-badge';
      if (state.status === 'running') badge.classList.add('running');
      else if (state.status === 'paused') badge.classList.add('warning');
    }
    updateTimerControls();
  }




  /* ---------------- 计时控制（开始 / 暂停 / 重置 / 自定义时间） ---------------- */
  function initTimerControls(containerId) {
    const c = $id(containerId);
    if (!c || c.dataset.bound) return;
    c.dataset.bound = '1';
    c.innerHTML = '' +
      '<button class="btn btn-light btn-sm" id="btnTimerStart" title="开始 / 继续计时">▶ 开始</button>' +
      '<button class="btn btn-light btn-sm" id="btnTimerPause" title="暂停计时">⏸ 暂停</button>' +
      '<button class="btn btn-light btn-sm" id="btnTimerReset" title="重置为试卷默认时长">↺ 重置</button>' +
      '<button class="btn btn-light btn-sm" id="btnTimerSet" title="自定义剩余时间并开始计时">⏱ 设置</button>';
    $id('btnTimerStart').addEventListener('click', function () {
      if (!state.test) { toast('请先加载试卷', 'warn'); return; }
      if (state.practiceMode) { toast('改错模式不限时，请切回考试模式', 'warn'); return; }
      if (state.status === 'submitted') return;
      if (state.secondsLeft <= 0) state.secondsLeft = state.test.duration_minutes * 60;
      startTimer();
    });
    $id('btnTimerPause').addEventListener('click', function () {
      pauseTimer();
    });
    $id('btnTimerReset').addEventListener('click', function () {
      if (!state.test) return;
      if (state.timerHandle) { clearInterval(state.timerHandle); state.timerHandle = null; }
      state.secondsLeft = state.test.duration_minutes * 60;
      state.status = 'idle';
      updateTimerUI();
      saveProgress();
      toast('已重置计时（' + formatTime(state.secondsLeft) + '），点击「开始」启动', 'success');
    });
    $id('btnTimerSet').addEventListener('click', openTimerSetModal);
    updateTimerControls();
  }

  function updateTimerControls() {
    const start = $id('btnTimerStart'), pause = $id('btnTimerPause'),
      reset = $id('btnTimerReset'), setb = $id('btnTimerSet');
    if (!start) return;
    const lock = !state.test || state.practiceMode || state.status === 'submitted';
    start.disabled = lock || state.status === 'running';
    pause.disabled = lock || state.status !== 'running';
    reset.disabled = lock;
    setb.disabled = lock;
    if (state.practiceMode) {
      [start, pause, reset, setb].forEach(function (b) {
        b.title = '改错模式不限时';
      });
    }
  }

  function ensureTimerModal() {
    if (document.getElementById('timerSetModal')) return;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.id = 'timerSetModal';
    el.style.display = 'none';
    el.innerHTML = '' +
      '<div class="modal" style="max-width:430px">' +
      '  <div class="modal-header"><h3>⏱ 自定义剩余时间</h3><button class="modal-close" data-close-timer>×</button></div>' +
      '  <div class="modal-body">' +
      '    <div class="field"><label>剩余时间（分钟）</label><input type="number" id="timerMinInput" min="1" max="180" value="' + (state.test ? Math.ceil(state.secondsLeft / 60) : 40) + '"></div>' +
      '    <p style="font-size:12.5px;color:var(--c-text-light);margin-bottom:12px">设置后将按该时间重置倒计时，并可选立即开始。</p>' +
      '    <div class="modal-foot">' +
      '      <button class="btn btn-ghost" data-close-timer>取消</button>' +
      '      <button class="btn btn-ghost" id="btnTimerApply">仅设置</button>' +
      '      <button class="btn btn-primary" id="btnTimerApplyStart">设置并开始计时</button>' +
      '    </div>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelectorAll('[data-close-timer]').forEach(function (b) {
      b.addEventListener('click', function () { el.style.display = 'none'; });
    });
    el.addEventListener('click', function (e) { if (e.target === el) el.style.display = 'none'; });
    el.querySelector('#btnTimerApply').addEventListener('click', function () {
      const m = readTimerMin();
      if (m === null) return;
      if (state.timerHandle) { clearInterval(state.timerHandle); state.timerHandle = null; }
      state.secondsLeft = m * 60;
      state.status = 'idle';
      updateTimerUI();
      saveProgress();
      el.style.display = 'none';
      toast('已设置剩余时间 ' + formatTime(state.secondsLeft) + '，点击「开始」启动', 'success');
    });
    el.querySelector('#btnTimerApplyStart').addEventListener('click', function () {
      const m = readTimerMin();
      if (m === null) return;
      startTimerWith(m * 60);
      el.style.display = 'none';
      toast('计时开始：' + formatTime(state.secondsLeft), 'success');
    });
    function readTimerMin() {
      const input = $id('timerMinInput');
      const m = parseInt(input.value, 10);
      if (isNaN(m) || m < 1 || m > 180) { toast('请输入 1 - 180 之间的分钟数', 'warn'); return null; }
      return m;
    }
  }

  function openTimerSetModal() {
    if (!state.test) { toast('请先加载试卷', 'warn'); return; }
    ensureTimerModal();
    const input = $id('timerMinInput');
    if (input) input.value = Math.max(1, Math.ceil(state.secondsLeft / 60));
    document.getElementById('timerSetModal').style.display = 'flex';
  }

  /* ---------------- 题目控件渲染 ---------------- */
  function buildQuestionControls(q, opts) {
    // 返回 { controls: HTMLElement, value: function() }
    opts = opts || {};
    const wrap = document.createElement('div');
    const t = q.type;
    const current = getAnswer(q.id);

    if (t === QTYPE.MULTIPLE_CHOICE || t === QTYPE.MULTIPLE_MULTI || t === QTYPE.MATCHING) {
      const list = document.createElement('div');
      list.className = 'options-list';
      (q.options || []).forEach(function (opt, idx) {
        const letter = /^([A-H])/.test(opt) ? opt[0] : String.fromCharCode(65 + idx);
        const label = document.createElement('label');
        label.className = 'option-item';
        const input = document.createElement('input');
        input.type = (t === QTYPE.MULTIPLE_MULTI) ? 'checkbox' : 'radio';
        input.name = q.id;
        input.value = letter;
        if (t === QTYPE.MULTIPLE_MULTI) {
          input.checked = (current || '').split(',').map(function (x) { return x.trim(); }).indexOf(letter) >= 0;
        } else {
          input.checked = current === letter;
        }
        input.addEventListener('change', function () {
          if (t === QTYPE.MULTIPLE_MULTI) {
            const picked = wrap.querySelectorAll('input:checked');
            const val = Array.prototype.map.call(picked, function (el) { return el.value; }).sort().join(',');
            setAnswer(q.id, val);
            label.classList.toggle('selected', input.checked);
          } else {
            setAnswer(q.id, input.checked ? input.value : '');
            label.classList.toggle('selected', input.checked);
          }
          if (state.onAnswerChange) state.onAnswerChange(q.id);
        });
        const text = document.createElement('span');
        text.innerHTML = esc(opt);
        label.appendChild(input);
        label.appendChild(text);
        if (input.checked) label.classList.add('selected');
        list.appendChild(label);
      });
      wrap.appendChild(list);
    } else if (t === QTYPE.TFNG || t === QTYPE.YNNG) {
      const list = document.createElement('div');
      list.className = 'options-list';
      (q.options || ['TRUE', 'FALSE', 'NOT GIVEN']).forEach(function (opt, idx) {
        const letter = String.fromCharCode(65 + idx);
        const label = document.createElement('label');
        label.className = 'option-item';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = q.id;
        input.value = opt;
        input.checked = current === opt;
        input.addEventListener('change', function () {
          setAnswer(q.id, input.checked ? opt : '');
          label.classList.toggle('selected', input.checked);
          if (state.onAnswerChange) state.onAnswerChange(q.id);
        });
        const text = document.createElement('span');
        text.innerHTML = esc(opt);
        label.appendChild(input);
        label.appendChild(text);
        if (input.checked) label.classList.add('selected');
        list.appendChild(label);
      });
      wrap.appendChild(list);
    } else {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'answer-input';
      input.placeholder = opts.placeholder || '在此输入答案';
      input.value = current || '';
      input.addEventListener('input', function () {
        setAnswer(q.id, input.value);
        if (state.onAnswerChange) state.onAnswerChange(q.id);
      });
      wrap.appendChild(input);
    }
    return wrap;
  }

  function typeLabel(t) { return QTYPE_LABEL[t] || '题目'; }

  /* ---------------- 底部题目导航 ---------------- */
  function renderNavigator(targetEl, currentQid) {
    if (!targetEl) return;
    targetEl.innerHTML = '';
    state.allQuestions.forEach(function (q) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qn' + (isAnswered(q.id) ? ' answered' : '') + (q.id === currentQid ? ' current' : '');
      btn.textContent = q.number;
      btn.title = '第 ' + q.number + ' 题' + (isAnswered(q.id) ? '（已作答）' : '（未作答）');
      btn.addEventListener('click', function () {
        if (state.onJump) state.onJump(q.id);
      });
      targetEl.appendChild(btn);
    });
  }

  function updateNavigator() {
    const nav = $id('questionNav');
    if (!nav) return;
    nav.querySelectorAll('.qn').forEach(function (btn) {
      const idx = +btn.textContent;
      const q = state.allQuestions.find(function (x) { return x.number === idx; });
      if (!q) return;
      btn.classList.toggle('answered', isAnswered(q.id));
    });
  }

  function highlightQuestion(qid) {
    document.querySelectorAll('.question-block').forEach(function (el) {
      el.classList.remove('highlight');
    });
    const target = document.querySelector('.question-block[data-qid="' + qid + '"]');
    if (target) {
      target.classList.add('highlight');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(function () { target.classList.remove('highlight'); }, 1800);
    }
  }


  /* ---------------- 自动批改 ---------------- */
  function isCorrect(q) {
    const user = getAnswer(q.id);
    if (user === undefined || user === null || String(user).trim() === '') return null; // 未答
    if (q.type === QTYPE.MULTIPLE_CHOICE || q.type === QTYPE.MATCHING) {
      return String(user).trim().toUpperCase() === String(q.answer).trim().toUpperCase();
    }
    if (q.type === QTYPE.MULTIPLE_MULTI) {
      const a = String(user).toUpperCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean).sort().join(',');
      const b = String(q.answer).toUpperCase().split(',').map(function (x) { return x.trim(); }).filter(Boolean).sort().join(',');
      return a === b;
    }
    if (q.type === QTYPE.TFNG || q.type === QTYPE.YNNG) {
      const map = { T: 'TRUE', F: 'FALSE', Y: 'YES', N: 'NO', NG: 'NOT GIVEN' };
      const norm = function (v) {
        const up = String(v).trim().toUpperCase();
        return map[up] || up;
      };
      return norm(user) === norm(q.answer);
    }
    // 填空题：归一化比较，支持 | 分隔的多个可接受答案
    const accepted = splitAcceptable(q.answer).map(normalizeAnswer);
    return accepted.indexOf(normalizeAnswer(user)) >= 0;
  }

  function gradeTest() {
    const result = { totalScore: 0, maxScore: 0, correctCount: 0, wrongCount: 0, unansweredCount: 0, sections: [] };
    // 写作模块按 tasks 组织；其它模块按 sections 组织
    const groups = state.module === 'writing'
      ? state.test.tasks.map(function (t) {
          return { title: t.title, questions: [{ id: t.id, number: t.type === 'task1' ? 1 : 2, type: 'writing', question: t.title, score: 1, answer: '' }] };
        })
      : state.test.sections;
    groups.forEach(function (sec) {
      const sr = { title: sec.title, questions: [], score: 0, max: 0 };
      sec.questions.forEach(function (q) {
        let r = isCorrect(q);
        // 写作题不自动判分：已写即算完成
        if (q.type === 'writing') r = isAnswered(q.id);
        sr.max += q.score;
        result.maxScore += q.score;
        if (r === true) { sr.score += q.score; result.totalScore += q.score; result.correctCount++; }
        else if (r === false) { result.wrongCount++; }
        else { result.unansweredCount++; }
        sr.questions.push({ q: q, correct: r });
      });
      result.sections.push(sr);
    });
    return result;
  }

  function showResults() {
    const result = gradeTest();
    const body = $id('resultBody');
    if (!body) return;
    let html = '<div class="result-summary">';
    if (state.module === 'writing') {
      html += '<div class="result-score"><div class="score-lbl">写作任务已完成，请对照范文自查</div><div class="score-big">✓</div></div>';
      html += '<div class="result-stat"><span class="rs-num">' + result.totalScore + '</span><span class="rs-lbl">已完成题目数</span></div>';
    } else {
      html += '<div class="result-score"><div class="score-big">' + result.totalScore + ' / ' + result.maxScore + '</div><div class="score-lbl">总分</div></div>';
      html += '<div class="result-stat"><span class="rs-num" style="color:var(--c-green)">' + result.correctCount + '</span><span class="rs-lbl">正确</span></div>';
      html += '<div class="result-stat"><span class="rs-num" style="color:var(--c-red)">' + result.wrongCount + '</span><span class="rs-lbl">错误</span></div>';
      html += '<div class="result-stat"><span class="rs-num" style="color:var(--c-gray)">' + result.unansweredCount + '</span><span class="rs-lbl">未作答</span></div>';
    }
    html += '</div>';

    result.sections.forEach(function (sr) {
      html += '<div class="section-result"><div class="sr-head"><b>' + esc(sr.title) + '</b><span class="sr-score">得分 ' + sr.score + ' / ' + sr.max + '</span></div>';
      sr.questions.forEach(function (item) {
        const q = item.q;
        const flag = item.correct === true ? '✅' : (item.correct === false ? '❌' : '⬜');
        const userAns = isAnswered(q.id) ? getAnswer(q.id) : '（未作答）';
        let bodyHtml = '<span class="rq-num">' + q.number + '.</span><span class="rq-body">';
        bodyHtml += '<div>' + esc(q.question) + '</div>';
        bodyHtml += '<div class="correct-answer-line">正确：<b>' + esc(q.answer) + '</b>　你的答案：' +
          (item.correct === true ? '<span class="your-answer-right">' : '<span class="your-answer-wrong">') + esc(userAns) + '</span>';
        if (q.explanation) bodyHtml += '<br><span style="color:var(--c-text-light)">解析：' + esc(q.explanation) + '</span>';
        bodyHtml += '</div></span><span class="rq-flag">' + flag + '</span>';
        html += '<div class="result-q">' + bodyHtml + '</div>';
      });
      html += '</div>';
    });
    if (state.module === 'writing') {
      html += '<div style="margin-top:8px">';
      (state.test.tasks || []).forEach(function (task, i) {
        if (task.sample_answer) {
          html += '<div class="section-result"><div class="sr-head"><b>范文：' + esc(task.title) + '</b></div>' +
            '<div style="padding:10px 14px;font-size:13.5px;line-height:1.8;white-space:pre-wrap">' + esc(task.sample_answer) + '</div></div>';
        }
      });
      html += '</div>';
    }
    body.innerHTML = html;
    openModal('resultModal');
  }


  /* ---------------- 弹窗 / 导入 ---------------- */
  function openModal(id) {
    const el = $id(id);
    if (el) { el.style.display = 'flex'; }
  }
  function closeModal(id) {
    const el = $id(id);
    if (el) { el.style.display = 'none'; }
  }
  function setupModalTabs(modalEl) {
    if (!modalEl) return;
    const tabs = modalEl.querySelectorAll('.modal-tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        modalEl.querySelectorAll('.modal-tab').forEach(function (t) { t.classList.remove('active'); });
        modalEl.querySelectorAll('.modal-tab-panel').forEach(function (p) { p.classList.remove('active'); });
        tab.classList.add('active');
        const panel = modalEl.querySelector('.modal-tab-panel[data-panel="' + tab.dataset.tab + '"]');
        if (panel) panel.classList.add('active');
      });
    });
  }
  function readJSONFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        try { resolve(JSON.parse(reader.result)); }
        catch (e) { reject(new Error('JSON 解析失败：' + e.message)); }
      };
      reader.onerror = function () { reject(new Error('文件读取失败')); };
      reader.readAsText(file);
    });
  }
  function exportAnswersJSON() {
    const payload = { test_id: state.test ? state.test.id : '', title: state.test ? state.test.title : '', answers: state.answers };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ielts_answers_' + (state.module || 'test') + '_' + Date.now() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function downloadTextFile(name, text) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function rememberTestData(test, module) {
    try { localStorage.setItem('ielts_testdata_' + module, JSON.stringify(test)); } catch (e) {}
  }
  function getStoredTestData(module) {
    try {
      const raw = localStorage.getItem('ielts_testdata_' + module);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function setModule(module) {
    state.module = module;
  }
  function getAllQuestions() { return state.allQuestions; }
  function getTest() { return state.test; }
  function getState() { return state; }

  /* ---------------- 模式切换（考试 / 改错） ---------------- */
  function buildModeToggle(containerId, onChange) {
    const el = $id(containerId);
    if (!el) return;
    el.innerHTML = '' +
      '<div class="mode-toggle">' +
      '<button type="button" class="mode-btn active" data-mode="exam" title="限时、按分段展示">考试模式</button>' +
      '<button type="button" class="mode-btn" data-mode="practice" title="全部题目一次展示，不限时，可对照答案">改错模式</button>' +
      '</div>';
    el.querySelectorAll('.mode-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        el.querySelectorAll('.mode-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        if (onChange) onChange(btn.dataset.mode);
      });
    });
  }
  function setModeToggle(containerId, mode) {
    const el = $id(containerId);
    if (!el) return;
    el.querySelectorAll('.mode-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
  }

  /* ---------------- 试卷库（IndexedDB） ---------------- */
  let bankOpts = null;

  function ensureBankModal() {
    if (document.getElementById('testBankModal')) return;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.id = 'testBankModal';
    el.style.display = 'none';
    el.innerHTML = '' +
      '<div class="modal">' +
      '  <div class="modal-header"><h3>📚 试卷库（本地数据库）</h3><button class="modal-close" data-close-testbank>×</button></div>' +
      '  <div class="modal-body">' +
      '    <div class="testbank-actions">' +
      '      <button class="btn btn-primary" id="btnSaveToBank">💾 保存当前试卷到题库</button>' +
      '      <button class="btn btn-ghost" id="btnClearBank">🗑 清空题库</button>' +
      '      <span style="font-size:12.5px;color:var(--c-text-light);align-self:center">数据保存在浏览器本地数据库（IndexedDB），含听力音频。</span>' +
      '    </div>' +
      '    <div id="testBankList"></div>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('[data-close-testbank]').addEventListener('click', closeTestBank);
    el.addEventListener('click', function (e) { if (e.target === el) closeTestBank(); });
    el.querySelector('#btnSaveToBank').addEventListener('click', saveCurrentToBank);
    el.querySelector('#btnClearBank').addEventListener('click', clearBank);
  }

  function openTestBank(module, opts) {
    ensureBankModal();
    bankOpts = opts || {};
    bankOpts.module = module;
    document.getElementById('testBankModal').style.display = 'flex';
    refreshBankList();
  }

  function closeTestBank() {
    const el = $id('testBankModal');
    if (el) el.style.display = 'none';
  }

  function bankQuestionCount(data) {
    if (!data) return 0;
    if (Array.isArray(data.tasks)) return data.tasks.length;
    let n = 0;
    (data.sections || []).forEach(function (s) { n += (s.questions || []).length; });
    return n;
  }


  function refreshBankList() {
    const list = $id('testBankList');
    if (!list) return;
    list.innerHTML = '<div style="text-align:center;color:var(--c-text-light);padding:16px">加载中…</div>';
    window.IELTS_DB.list(bankOpts.module).then(function (records) {
      if (!records || !records.length) {
        list.innerHTML = '<div class="empty-bank">题库为空。加载题目后点击「保存当前试卷到题库」即可保存多套试卷。</div>';
        return;
      }
      list.innerHTML = '';
      records.slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); })
        .forEach(function (rec) {
          const item = document.createElement('div');
          item.className = 'testbank-item';
          const audioCount = rec.audioFiles ? Object.keys(rec.audioFiles).length : 0;
          item.innerHTML = '' +
            '<div class="tbi-main"><div class="tbi-title">' + esc(rec.title) + '</div>' +
            '<div class="tbi-meta">保存于 ' + new Date(rec.updatedAt).toLocaleString() +
            ' · ' + bankQuestionCount(rec.data) + ' 题' +
            (audioCount ? ' · 🎵 ' + audioCount + ' 段音频' : '') + '</div></div>' +
            '<div class="tbi-actions">' +
            '<button class="btn btn-sm btn-primary" data-act="load">载入</button>' +
            '<button class="btn btn-sm btn-ghost" data-act="rename">重命名</button>' +
            '<button class="btn btn-sm btn-danger" data-act="del">删除</button></div>';
          item.querySelector('[data-act="load"]').addEventListener('click', function () {
            if (bankOpts.onLoad) bankOpts.onLoad(rec);
            closeTestBank();
          });
          item.querySelector('[data-act="rename"]').addEventListener('click', function () {
            const name = window.prompt('输入新的试卷名称：', rec.title);
            if (!name || !name.trim()) return;
            rec.title = name.trim();
            if (rec.data) rec.data.title = name.trim();
            window.IELTS_DB.save(rec).then(function () {
              refreshBankList();
              toast('已重命名', 'success');
            }).catch(function (err) { toast('保存失败：' + err.message, 'error'); });
          });
          item.querySelector('[data-act="del"]').addEventListener('click', function () {
            if (!window.confirm('确定删除试卷「' + rec.title + '」吗？')) return;
            window.IELTS_DB.remove(rec.id).then(function () {
              refreshBankList();
              toast('已删除', 'success');
            }).catch(function (err) { toast('删除失败：' + err.message, 'error'); });
          });
          list.appendChild(item);
        });
    }).catch(function (err) {
      list.innerHTML = '<div style="color:var(--c-red)">数据库读取失败：' + esc(err.message) + '（请确认浏览器支持 IndexedDB）</div>';
    });
  }

  function saveCurrentToBank() {
    if (!bankOpts || !bankOpts.collectRecord) { toast('请先加载试卷', 'warn'); return; }
    let rec;
    try { rec = bankOpts.collectRecord(); } catch (e) { toast('获取试卷失败：' + e.message, 'error'); return; }
    if (!rec || !rec.data) { toast('当前没有可保存的试卷', 'warn'); return; }
    const title = window.prompt('试卷名称：', rec.title || rec.data.title || '未命名试卷');
    if (!title || !title.trim()) return;
    const record = {
      id: rec.id || ('bank_' + bankOpts.module + '_' + Date.now()),
      module: bankOpts.module,
      title: title.trim(),
      data: rec.data,
      audioFiles: rec.audioFiles || {}
    };
    window.IELTS_DB.save(record).then(function () {
      toast('已保存到题库', 'success');
      refreshBankList();
    }).catch(function (err) { toast('保存失败：' + err.message, 'error'); });
  }

  function clearBank() {
    if (!bankOpts || !bankOpts.module) return;
    if (!window.confirm('确定清空「' + MODULE_CONFIG[bankOpts.module].title + '」的全部试卷吗？此操作不可恢复。')) return;
    window.IELTS_DB.list(bankOpts.module).then(function (records) {
      const ps = (records || []).map(function (r) { return window.IELTS_DB.remove(r.id); });
      return Promise.all(ps);
    }).then(function () {
      refreshBankList();
      toast('题库已清空', 'success');
    }).catch(function (err) { toast('清空失败：' + err.message, 'error'); });
  }



  /* ---------------- 文本高亮（标注重要信息） ---------------- */
  const HL_CONTAINERS = ['sectionContent', 'passageContent', 'questionList', 'taskContent'];
  const HL_TOOL = { tool: 'pen', color: 'yellow' };
  let hlToolbarBound = false;

  function findHlContainerKey(node) {
    let el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
    while (el) {
      if (el.id && HL_CONTAINERS.indexOf(el.id) >= 0) return el.id;
      el = el.parentElement;
    }
    return null;
  }

  function isInsideMark(node, container) {
    let p = node.parentNode;
    while (p && p !== container) {
      if (p.tagName === 'MARK' && p.classList && p.classList.contains('hl')) return true;
      p = p.parentNode;
    }
    return false;
  }

  function wrapRange(range, color) {
    const mark = document.createElement('mark');
    mark.className = 'hl hl-' + color;
    try {
      range.surroundContents(mark);
    } catch (e) {
      const frag = range.extractContents();
      mark.appendChild(frag);
      range.insertNode(mark);
    }
    return mark;
  }

  function ensureHighlightToolbar() {
    if (document.getElementById('hlToolbar')) return;
    const el = document.createElement('div');
    el.className = 'hl-toolbar';
    el.id = 'hlToolbar';
    el.innerHTML = '' +
      '<span style="font-size:12px;color:var(--c-text-light);margin-right:2px">🖍 标注</span>' +
      '<button class="btn btn-sm hl-tool-btn active" id="hlPen" title="选中文字后松开鼠标即高亮">🖊 高亮</button>' +
      '<button class="hl-color-btn hl-yellow active" data-color="yellow" title="黄色"></button>' +
      '<button class="hl-color-btn hl-green" data-color="green" title="绿色"></button>' +
      '<button class="hl-color-btn hl-pink" data-color="pink" title="粉色"></button>' +
      '<button class="btn btn-sm hl-tool-btn" id="hlErase" title="点击已高亮的文字可擦除">🧽 擦除</button>' +
      '<button class="btn btn-sm btn-danger" id="hlClearAll" title="清除本试卷全部高亮">清除全部</button>';
    document.body.appendChild(el);
    el.querySelector('#hlPen').addEventListener('click', function () {
      HL_TOOL.tool = 'pen';
      el.querySelector('#hlPen').classList.add('active');
      el.querySelector('#hlErase').classList.remove('active');
    });
    el.querySelector('#hlErase').addEventListener('click', function () {
      HL_TOOL.tool = 'erase';
      el.querySelector('#hlErase').classList.add('active');
      el.querySelector('#hlPen').classList.remove('active');
    });
    el.querySelectorAll('.hl-color-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        HL_TOOL.color = b.dataset.color;
        el.querySelectorAll('.hl-color-btn').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
      });
    });
    el.querySelector('#hlClearAll').addEventListener('click', clearAllHighlights);
    if (!hlToolbarBound) {
      hlToolbarBound = true;
      document.addEventListener('mouseup', onHlMouseUp);
    }
  }


  function onHlMouseUp(e) {
    const key = findHlContainerKey(e.target);
    if (!key) return;
    if (HL_TOOL.tool === 'erase') {
      let mark = e.target;
      while (mark && !(mark.tagName === 'MARK' && mark.classList.contains('hl'))) mark = mark.parentElement;
      if (mark) unwrapHighlight(mark, key);
      return;
    }
    if (HL_TOOL.tool !== 'pen') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const container = document.getElementById(key);
    if (!container || !container.contains(range.commonAncestorContainer)) return;
    const text = range.toString();
    if (!text.trim()) { sel.removeAllRanges(); return; }
    wrapRange(range, HL_TOOL.color);
    const arr = state.highlights[key] = state.highlights[key] || [];
    arr.push({ text: text, color: HL_TOOL.color });
    sel.removeAllRanges();
    saveProgress();
    toast('已高亮：' + (text.length > 18 ? text.slice(0, 18) + '…' : text), 'success');
  }

  function unwrapHighlight(mark, key) {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    reSerializeHighlights(key);
    saveProgress();
  }

  function reSerializeHighlights(key) {
    const container = document.getElementById(key);
    if (!container) return;
    const arr = [];
    container.querySelectorAll('mark.hl').forEach(function (m) {
      const cm = m.className.match(/hl-(yellow|green|pink)/);
      arr.push({ text: m.textContent, color: cm ? cm[1] : 'yellow' });
    });
    state.highlights[key] = arr;
  }

  function applyHighlights(container, key) {
    if (!container) return;
    const entries = (state.highlights[key] || []).slice();
    entries.forEach(function (e) {
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (isInsideMark(node, container)) continue;
        const idx = node.textContent.indexOf(e.text);
        if (idx < 0) continue;
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + e.text.length);
        wrapRange(range, e.color);
        break;
      }
    });
  }

  function resetHighlightsState() {
    state.highlights = {};
  }

  function clearAllHighlights() {
    if (!window.confirm('确定清除本试卷的所有高亮标记吗？')) return;
    Object.keys(state.highlights).forEach(function (key) {
      const c = document.getElementById(key);
      if (c) {
        c.querySelectorAll('mark.hl').forEach(function (m) {
          const parent = m.parentNode;
          if (parent) {
            while (m.firstChild) parent.insertBefore(m.firstChild, m);
            parent.removeChild(m);
          }
        });
      }
    });
    state.highlights = {};
    saveProgress();
    toast('已清除全部高亮', 'success');
  }

  /* ---------------- 导出公共 API ---------------- */
  window.IELTS = {
    QTYPE: QTYPE,
    MODULE_CONFIG: MODULE_CONFIG,
    state: state,
    $id: $id,
    esc: esc,
    toast: toast,
    formatTime: formatTime,
    normalizeTest: normalizeTest,
    validateTest: validateTest,
    parseText: parseText,
    setModule: setModule,
    getTest: getTest,
    getAllQuestions: getAllQuestions,
    getState: getState,
    setAnswer: setAnswer,
    getAnswer: getAnswer,
    isAnswered: isAnswered,
    answeredCount: answeredCount,
    saveProgress: saveProgress,
    loadProgress: loadProgress,
    clearProgress: clearProgress,
    startTimer: startTimer,
    pauseTimer: pauseTimer,
    resetTimer: resetTimer,
    startTimerWith: startTimerWith,
    updateTimerUI: updateTimerUI,
    initTimerControls: initTimerControls,
    updateTimerControls: updateTimerControls,
    openTimerSetModal: openTimerSetModal,
    ensureHighlightToolbar: ensureHighlightToolbar,
    applyHighlights: applyHighlights,
    resetHighlightsState: resetHighlightsState,
    clearAllHighlights: clearAllHighlights,
    buildQuestionControls: buildQuestionControls,
    renderNavigator: renderNavigator,
    updateNavigator: updateNavigator,
    highlightQuestion: highlightQuestion,
    typeLabel: typeLabel,
    gradeTest: gradeTest,
    showResults: showResults,
    isCorrect: isCorrect,
    openModal: openModal,
    closeModal: closeModal,
    setupModalTabs: setupModalTabs,
    readJSONFile: readJSONFile,
    rememberTestData: rememberTestData,
    getStoredTestData: getStoredTestData,
    buildModeToggle: buildModeToggle,
    setModeToggle: setModeToggle,
    openTestBank: openTestBank,
    closeTestBank: closeTestBank,
    refreshBankList: refreshBankList,
    saveCurrentToBank: saveCurrentToBank,
    bankQuestionCount: bankQuestionCount,
    exportAnswersJSON: exportAnswersJSON,
    downloadTextFile: downloadTextFile
  };
})();

