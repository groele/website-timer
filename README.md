# 🎓 网站使用时长统计器 (博士科研专属版) - Website Timer Pro

<p align="center">
  <img src="icons/icon128.png" alt="Website Timer Logo" width="96" height="96" />
</p>

<p align="center">
  <strong>专为硕博科研人员、学术攻坚者与深度学习开发者打造的高性能 Chrome 浏览行为与专注统计扩展</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-brightgreen.svg" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Version-v2.8.0-blue.svg" alt="Version 2.8.0" />
  <img src="https://img.shields.io/badge/Platform-Chrome%20%7C%20Edge%20%7C%20Brave-success.svg" alt="Platform" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local%20Only-orange.svg" alt="Privacy First" />
  <img src="https://img.shields.io/badge/Technology-Vanilla%20JS%20%26%20CSS-yellow.svg" alt="Pure Vanilla" />
  <img src="https://img.shields.io/badge/License-MIT-purple.svg" alt="MIT License" />
</p>

---

## 📖 项目简介 (Introduction)

在攻读博士学位与开展深度科研的过程中，我们常常需要在数十个文献标签页、代码仓库与学术工具之间高频穿梭。传统时间管理扩展要么因为过频的页面切换丢失碎片时间，要么因为 MV3 后台休眠而漏算时长，或者充满刺眼的弹窗和繁重的网络上传。

**网站使用时长统计器 (博士科研版) v2.8.0** 旨在提供一个**分秒必争、极致稳健、零网络依赖、高审美质感**的一站式学术生产力伴侣：
- 🔍 **超全期刊识别** 智能覆盖 Nature, Science, Cell, Elsevier, Springer, Wiley, IEEE, ACM, Oxford, Cambridge, MDPI, Frontiers, arXiv, PubMed, CNKI, 万方, 维普等全球 100+ 权威出版集团、期刊库与高校域，搭载 Dublin Core / Highwire Press / DOI 页面元数据动态学术感应。
- 🔥 **活跃热度矩阵 2.0** 遵循 ISO-8601 周历严格对齐哲学，支持「🎓科研 / ⏱️综合 / 🎯专注度」三大光晕模式、16/26/52周伸缩、宏观看板与一键单日穿梭下钻。
- 🛡️ **坚如磐石** 克服 Chrome MV3 Service Worker 挂起机制，采用 `chrome.alarms` 心跳保活与串行写队列，永不丢数据。
- 🖥️ **沉浸研读** 支持全局快捷键 `Alt+Shift+F` 随时呼出独立原生全屏视窗、α 脑波双耳差频与深度褐噪合成器。
- 📊 **学术报表与社交分享** 视网膜级 Canvas 离线打卡战报长图（支持一键复制到剪贴板）、一键复制纯文本科研日报、独立交互式 HTML 报告与 Markdown 报告。

---

## 🌟 核心特性 (Features)

### 1. 🎓 全球多学科学术期刊与知识库超广自适应
- **权威学术出版平台全覆盖**：内置全球主流学术期刊数据库与顶会平台（Nature Portfolio, Science/AAAS, Cell Press, ScienceDirect/Elsevier, SpringerLink, Wiley Online Library, IEEE Xplore, ACM Digital Library, Oxford Academic, Cambridge Core, PNAS, The Lancet, NEJM, JAMA, BMJ, PLOS, eLife, Taylor & Francis, SAGE, IOP, APS, ACS, RSC, AIP, MDPI, Frontiers, arXiv, bioRxiv, medRxiv, ChemRxiv, SSRN, PubMed, Europe PMC, Web of Science, Scopus, DBLP, CNKI 中国知网, 万方, 维普, 超星等）。
- **全球高校与科研院所域名通配**：基于智能正则广泛识别 `.edu`, `.edu.cn`, `.ac.uk`, `.ac.jp`, `.ac.kr`, `.edu.hk`, `.edu.tw`, `.edu.sg`, `.edu.au`, `.ac.in`, `.res.in`, `.cas.cn` (中科院) 等全球学术机构。
- **页面元数据与 DOI 动态自动捕获**：即使访问独立小众期刊，只要页面包含 Highwire Press (`citation_*`)、Dublin Core (`dc.*`)、PRISM 标准元标签或标准 DOI 链接，插件即自动将其识别为学术科研，真正实现期刊零死角兼容。
- **自定义周研读目标与课题笔记**：设定每周 10h/20h/30h/40h 科研投入指标，为每个站点记录课题标签（如 `#Diffusion模型`、`#NeurIPS投稿`）。

### 2. 🔥 浏览活跃热度矩阵 2.0 (Heatmap Matrix 2.0)
- **严格时间空间化**：基于 ISO-8601 国际标准日历，严格按周一至周日排布网格，配有清晰的星期坐标标尺（一/三/五/日）与月份过渡轴。
- **学术双视角与三阶光晕**：提供「🎓 科研 (高贵紫罗兰光晕)」、「⏱️ 综合 (生机翡翠绿光晕)」、「🎯 专注度 (琥珀至深邃靛蓝)」三大视觉流。
- **宏观看板与连续天数**：实时统计当前跨度内的活跃打卡天数、累计科研小时数、单日最高攻坚记录与当前连续天数。
- **多周跨度与一键穿梭下钻**：支持 16 周 / 26 周 / 52 周多档无损切换；鼠标掠过即刻探针解析，点击格子或「下钻」按钮瞬间将整个插件所有统计图表与时间轴锁定穿梭至该日！

### 3. ⚡ 极致稳健的 MV3 核心架构
- **MV3 Alarms 保活心跳**：后台常驻 `timer_heartbeat` 闹钟，解决 Service Worker 闲置被杀导致跨日结算和刷盘停滞的行业难题。
- **无脚本页与 PDF 初始激活**：在切换至 Chrome Web Store、原生 PDF 阅读器或无脚本页面时默认激活计时，绝不漏记。
- **高频切换碎片时间保留**：标签页切换时 $\ge 1000$ms 即刻入库，文献快速翻阅的碎片化心血同样被完整记录。
- **跨日平滑过渡**：零点无需重启浏览器，智能分割跨日时间块并重置每日限额状态。

### 4. 🛡️ 网页内限额提醒 (Shadow DOM 隔离)
- **温柔提醒 Banner**：在达到每日额度 80% 或 100% 时，在网页顶端以柔和渐变色滑入提醒。
- **100% 样式沙箱**：基于 **Shadow DOM (`attachShadow`)** 与 `all: initial`，完全不受原网页全局 CSS 污染，也不破坏原网页布局。

### 5. 🖥️ 全屏沉浸专注空间 (Focus Space)
- **独立全屏视窗 (`focus.html`)**：支持全局快捷键 `Alt+Shift+F` 随时唤醒，支持原生全屏特权与快捷键 `Esc` 自由出入。
- **原生多模式声景合成器**：使用 Web Audio API 原生差频合成柔和雨声 (Pink Noise)、深度沉浸褐噪 (Brown Noise) 与 432Hz α 脑波，离线可用且自动检测音频上下文状态。
- **漂浮星空粒子**：Canvas 原生轻量渲染 35 颗发光粒子，营造心流专注氛围。
- **学术警句灵感换词**：内置中英文学术研究励志名句，扫除科研瓶颈疲惫。

### 6. 📊 多维专业学术仪表盘
- **24小时双轨分布图**：每小时柱状图双色重叠显示🎓科研占比，搭配 5 段时刻精准标尺 (`00:00` - `24:00`)。
- **历史趋势柱状图**：带基准轴线与日期标尺，清晰洞察近 7 天 / 30 天产出起伏。
- **时间轴日志 (Timeline)**：毫秒级记录每日网页访问流向，支持一键回溯原始网页。
- **多维分类矢量环形图与标签分布图**：直观展示科研、工作、社交、娱乐耗时结构。

### 7. 📑 丰富的科研报告与社交战报分享
- **📸 高清打卡战报长图 (Canvas)**：一键渲染 750×1080 视网膜级暗夜琉璃战报海报，支持直接**复制到剪贴板**或下载为超清 PNG，专为微信/朋友圈/飞书打卡设计。
- **📋 一键生成科研日报**：智能提取今日研读时长、学术占比、专注评分、连续天数与 Top 5 站点课题，一键复制纯文本至工作群或组会汇报。
- **🌐 独立交互式 HTML 报告**：高颜值自包含 HTML，集成 CSS 质感卡片与数据表，双击即开，便于向导师汇报。
- **📝 Markdown 科研简报**：生成标准 GitHub 风格 Markdown 文档，直接嵌入 Obsidian、Notion 或学术博客。
- **📊 RFC 4180 CSV 导出**：支持全量历史 CSV 与单站点 7 天趋势明细 CSV。
- **💾 JSON 全量备份与还原**：数据本地漫游与迁移，零壁垒自由导入导出。

### 8. 🎨 现代琉璃拟态与自适应主题
- 支持 4 套精美配色体系：
  - 🌅 **Sunset (落日熔金 - 默认)**
  - 🌌 **Dark (深空暗夜 - 沉浸)**
  - 🍃 **Mint (清爽薄荷 - 护眼)**
  - 🔮 **Purple (紫罗兰沉思 - 学术)**
- 单站点趋势图自适应毛玻璃底色，深色模式零刺眼白斑。

---

## 🏗️ 架构设计 (Architecture)

```mermaid
graph TD
    A[Chrome Tabs & Windows] -->|Event Trigger| B(Background Service Worker)
    C[Content Script Probes] -->|PAGE_ACTIVITY_STATUS| B
    B -->|timer_heartbeat 1m| B
    B -->|Storage Queue| D[(chrome.storage.local)]
    
    subgraph UI Presentation
      E[Popup Dashboard] <-->|Read & Render| D
      F[Focus Fullscreen Space] <-->|Web Audio & Canvas| D
      G[Shadow DOM In-Page Banner] <--|SHOW_LIMIT_BANNER| B
    end
    
    subgraph Privacy Guarantee
      D -.->|100% Client-Side Only| H[Zero Network Requests / Zero Telemetry]
    end
```

---

## 📥 安装与使用指南 (Installation)

### 方式一：开发者模式手动加载（推荐）
1. 将本项目克隆或下载解压到本地目录（如 `D:\website-timer-extension`）；
2. 打开 Google Chrome 或基于 Chromium 的浏览器（Edge、Brave、Vivaldi 等）；
3. 在地址栏输入 `chrome://extensions/` 并回车；
4. 开启页面右上角的 **“开发者模式” (Developer mode)**；
5. 点击左上角的 **“加载已解压的扩展程序” (Load unpacked)**；
6. 选择本项目根目录，点击确认即可完成安装；
7. 将插件图标固定到浏览器工具栏，点击即可开启学术统计！

---

## ⌨️ 快捷键支持 (Keyboard Shortcuts)

| 场景 | 快捷键 | 功能 |
| :--- | :---: | :--- |
| **全屏专注页面** | `Space` (空格) | 开始 / 暂停专注倒计时 |
| **全屏专注页面** | `Esc` | 安全退出全屏沉浸空间 |
| **全屏专注页面** | `F11` | 切换浏览器窗口全局真全屏 |
| **全局弹窗** | `Esc` | 快速关闭单站下钻抽屉或确认弹窗 |

---

## 🔒 隐私安全宣言 (Privacy & Security)

- **100% 本地运行**：本插件不包含任何外部网络请求接口，不连接任何远端服务器。
- **零遥测与追踪**：绝不收集任何个人敏感信息、Cookie、登录凭证或私有浏览记录。
- **全权由您掌控**：所有数据均存放于您本机的 `chrome.storage.local`，您可随时在“全局设置”中一键导出备份或彻底销毁清空。

---

## 🤝 参与贡献 (Contributing)

欢迎提交 Issue 与 Pull Request！
1. Fork 本仓库；
2. 创建您的特性分支 (`git checkout -b feature/AmazingFeature`)；
3. 提交您的修改 (`git commit -m 'Add some AmazingFeature'`)；
4. 推送到远端分支 (`git push origin feature/AmazingFeature`)；
5. 开启 Pull Request。

---

## 📄 许可证 (License)

本项目基于 [MIT License](LICENSE) 协议开源。欢迎自由学术引用、学习与二次分发！