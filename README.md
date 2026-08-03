# IELTS 机考模拟系统
### IELTS Computer-Based Test Simulator

> 纯前端实现的雅思机考模拟程序，无需安装、无需服务器，用浏览器打开 `index.html` 即可使用。
> A pure front-end IELTS computer-based test (CBT) simulator — no server, no install, just open `index.html`.

[![Platform](https://img.shields.io/badge/Platform-Web%20%2F%20Static-blue)](#)
[![Tech](https://img.shields.io/badge/Tech-JavaScript%20%2B%20IndexedDB-green)](#)
[![License](https://img.shields.io/badge/License-Riley%20Bite-red)](#)
[![Author](https://img.shields.io/badge/Author-%40Riley%20Bite-orange)](#)

---

## ✨ 功能特性 / Features

### 🎧 听力 Listening
- 分段音频播放，支持 **一次批量导入 4 段音频**（按文件名关键词 `section1` / `s1` / `第1段` / `part1` 自动匹配分段）
- 40 分钟机考计时，分段切换，右侧答题卡实时统计
- 音频随试卷一起保存到题库（IndexedDB），载入自动恢复

### 📖 阅读 Reading
- 原文与题目分栏显示、分段切换，60 分钟计时
- 支持单选、填空、TRUE/FALSE/NOT GIVEN、YES/NO/NOT GIVEN、匹配题等全部核心题型

### ✍️ 写作 Writing
- Task 1 / Task 2 双任务，实时**中英文混排字数统计**，60 分钟计时
- 交卷后对照范文自查

### 🖍 文本高亮（标注重要信息）
- 用鼠标选中句子 / 词语即可高亮，支持 **黄 / 绿 / 粉** 三种颜色
- 支持擦除单处标记、清除全部；高亮随答题进度自动保存

### ⏱ 计时控制
- 顶栏左上角 **▶ 开始 / ⏸ 暂停 / ↺ 重置 / ⏱ 设置**
- **自定义剩余时间**：输入分钟数，可选「仅设置」或「设置并开始计时」
- 剩余 30% 变黄、15% 变红提醒

### 📚 试卷库（本地数据库 IndexedDB）
- 保存多套试卷，随时**载入 / 重命名 / 删除 / 清空**
- 听力分段音频 Blob 一并入库；首页显示试卷库概览

### 🔁 考试模式 / 改错模式
- **考试模式**：限时、按分段 / 任务展示，还原真实机考
- **改错模式**：全部题目一次展示、不限时自由作答，点击「检查答案」才显示对错（不即时对照），写作可显示范文

### 📥 自由导入题目
- **上传 JSON 文件** / **粘贴纯文本** / **加载内置示例** 三种方式
- 自动识别题型；答案支持 `|` 分隔多个可接受写法

### 💾 数据与隐私
- 所有数据（题目、答案、进度、试卷库、音频、高亮）保存在本地浏览器，**不上传任何服务器**
- 刷新页面自动恢复进度；支持导出答案 JSON

---

## 🚀 快速开始 / Quick Start

**方式一：直接打开**

下载 / clone 本项目后，直接用浏览器打开 `index.html`（推荐 Chrome / Edge / Safari）。

**方式二：本地静态服务器**

```bash
cd ielts_testsystem
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080
```

## 📄 如何导入自己的题目

进入任一模块 → 点击顶栏「导入题目」→ 选择三种方式之一：

### 1. 上传 JSON 文件

```json
{
  "title": "测试名称",
  "duration_minutes": 40,
  "sections": [
    {
      "title": "Section 1",
      "subtitle": "Questions 1-5",
      "instructions": "答题说明",
      "audio_url": "https://example.com/audio.mp3",
      "passage": "阅读原文（阅读模块必填）",
      "questions": [
        { "type": "multiple_choice", "question": "题目", "options": ["A. xx", "B. xx"], "answer": "B", "explanation": "解析", "score": 1 },
        { "type": "fill_blank", "question": "填空 ____", "answer": "library" },
        { "type": "true_false_not_given", "question": "TRUE/FALSE/NOT GIVEN", "answer": "TRUE" },
        { "type": "matching", "question": "匹配题",
          "options": ["A. 选项1", "B. 选项2"],
          "items": [{ "text": "匹配项1", "answer": "A" }, { "text": "匹配项2", "answer": "B" }] }
      ]
    }
  ]
}
```

写作模块使用 `tasks` 数组：`[{ "title": "Task 1", "prompt": "...", "word_limit": 150, "time_minutes": 20, "sample_answer": "范文" }]`。

支持题型：`multiple_choice`（单选）、`multiple_multi`（多选）、`fill_blank` / `short_answer`（填空）、`true_false_not_given`、`yes_no_not_given`、`matching`（匹配）。答案可用 `|` 分隔多个可接受写法（如 `"centre|center"`）。

### 2. 粘贴纯文本

```text
## 我的听力测试
时长: 40分钟
音频: https://example.com/audio.mp3

### Section 1 - Questions 1-5
Complete the notes below.

1. Customer name: ____
答案: Sarah

2. What kind of room?
A) A single room
B) A double room
C) A family room
答案: B

3. 这是一道 TRUE/FALSE/NOT GIVEN 题
答案: TRUE
```

规则：`##` 标题、`###` 分段、`1.` 题目、`A)` 选项、`答案: X`；含 TRUE/FALSE/NOT GIVEN 或 YES/NO/NOT GIVEN 自动识别对应题型。

### 3. 加载内置示例
一键载入听力 / 阅读 / 写作示例，快速体验完整流程。

> 参考 `samples/` 目录下的示例 JSON 文件作为模板。


---

## 📁 项目结构 / Project Structure

```
ielts_testsystem/
├── index.html          # 首页：模块入口 + 导入说明 + 试卷库概览
├── listening.html      # 听力模拟
├── reading.html        # 阅读模拟
├── writing.html        # 写作模拟
├── css/
│   └── styles.css      # 全局样式
├── js/
│   ├── common.js       # 核心引擎（标准化/批改/计时/高亮/试卷库 UI）
│   ├── db.js           # 本地数据库（IndexedDB）试卷库
│   ├── listening.js    # 听力逻辑（含批量音频导入）
│   ├── reading.js      # 阅读逻辑
│   ├── writing.js      # 写作逻辑
│   └── samples.js      # 内置示例
├── samples/            # 示例 JSON 文件
├── LICENSE             # 许可协议
└── README.md
```

## 📸 截图 / Screenshots

（稍后添加）

## 📌 开源到 GitHub / Publish to GitHub

```bash
cd ielts_testsystem
git init
git add .
git commit -m "init: IELTS CBT simulator"
# 在 GitHub 新建仓库后：
git remote add origin https://github.com/<你的用户名>/ielts_testsystem.git
git push -u origin main
```

> ⚠️ 上传到 GitHub 即属于**公开再分发**。按本项目许可协议，请先确保你已获得版权所有者授权，或仅用于展示你的个人主页仓库。更多说明见下方「版权与许可」。

## ⚖️ 版权与许可 / Copyright & License

**© 2026 Riley Bite · 保留所有权利 / All rights reserved.**

本项目采用 **《Riley Bite 软件许可协议》**（见 [LICENSE](./LICENSE)），要点：

| 允许 ✅ | 禁止 ❌ |
|---------|---------|
| 免费下载 | 未经书面授权**二次分发**（转载 / 转售 / 上传至其他平台 / 打包发布） |
| 个人学习、研究、教学、备考使用 | 商业用途（未经授权） |
| fork 并私下修改自用 | 公开展示或再分发修改后的版本 |

- 完整条款以 `LICENSE` 文件为准。
- 如需转载、商用或将其作为产品的一部分，请先联系版权所有者取得书面授权。
- 本软件与 British Council / IDP / Cambridge 等雅思官方机构**无任何关联**，仅供备考练习使用。

## 💬 联系方式 / Contact

欢迎 **Star ⭐** 本项目。如需授权、反馈或合作，请通过 GitHub Issues 联系。

---

> **免责声明**：本软件按「现状」提供，仅供学习与备考练习参考，不构成对雅思考试成绩的任何保证。

