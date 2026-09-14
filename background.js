// 网站使用时长统计后台脚本 (博士科研专属增强版)

class WebsiteTimer {
  constructor() {
    this.activeTabInfo = null;
    this.lastActiveTime = null;
    this.lastHeartbeatTime = null;
    this.continuousActiveTime = 0;
    this.isUserActive = false;
    this.isSaving = false;
    this.currentDay = this.getTodayKey();
    this.storageQueue = Promise.resolve();
    this.isInStorageQueue = false;
    this.lastRolloverDate = null;
    this.dynamicAcademicDomains = new Set();
    
    this.defaultSettings = {
      blackList: ['newtab', 'extensions', 'devtools', 'localhost', '127.0.0.1'],
      minTimeThreshold: 5000,
      retentionDays: 90,
      isPaused: false,
      breakReminderMins: 45,
      subdomainGrouping: false,
      dailyLimits: {
        global: 0,
        domains: {}
      },
      customCategories: {},
      notifiedLimits: {},
      pomoBlockDistract: false,
      siteNotes: {}
    };

    this.settings = { ...this.defaultSettings };
    this.initSettings();
    this.initPomodoro();
    this.setupAlarms();
    this.initializeEventListeners();
    this.updateBadge();
    this.syncCurrentActiveTab();
  }

  setupAlarms() {
    if (chrome.alarms) {
      chrome.alarms.get('timer_heartbeat', (alarm) => {
        if (!alarm) {
          chrome.alarms.create('timer_heartbeat', { periodInMinutes: 1 });
        }
      });
      this.scheduleMidnightAlarm();
    }
  }

  getNextMidnightTimestamp() {
    const now = new Date();
    // 设定于明天凌晨 00:00:01 唤醒，预留1秒缓冲以确保本地系统绝对跨入新的一天
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
    return nextMidnight.getTime();
  }

  scheduleMidnightAlarm() {
    if (!chrome.alarms) return;
    const when = this.getNextMidnightTimestamp();
    chrome.alarms.create('daily_midnight_alarm', { when });
    console.log(`[网站统计] 已配置每日凌晨自动重置定时器，预计下次触发时间: ${new Date(when).toLocaleString('zh-CN')}`);
  }

  async syncCurrentActiveTab() {
    try {
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tabs && tabs.length > 0 && tabs[0].id) {
        await this.handleTabChange(tabs[0].id);
      }
    } catch (e) {
      console.log('同步活动标签页失败:', e);
    }
  }

  getTodayKey() {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  runInStorageQueue(task) {
    // 🛡️ 防止队列重入死锁：如果当前已在任务执行链中，直接在当前异步上下文中执行
    if (this.isInStorageQueue) {
      return Promise.resolve().then(() => task());
    }
    if (!this.storageQueue) {
      this.storageQueue = Promise.resolve();
    }
    this.storageQueue = this.storageQueue.then(async () => {
      this.isInStorageQueue = true;
      try {
        return await task();
      } finally {
        this.isInStorageQueue = false;
      }
    }).catch((err) => {
      this.isInStorageQueue = false;
      console.error('存储队列任务异常:', err);
    });
    return this.storageQueue;
  }

  extractDomain(url) {
    try {
      if (!url || typeof url !== 'string') return null;
      const urlObj = new URL(url);
      const ignoredProtocols = ['chrome:', 'chrome-extension:', 'edge:', 'about:', 'file:', 'data:', 'blob:', 'javascript:', 'view-source:', 'brave:', 'opera:'];
      if (ignoredProtocols.includes(urlObj.protocol)) {
        return null;
      }
      let host = (urlObj.hostname || '').replace(/^www\./, '').trim().toLowerCase();
      if (!host) return null;

      if (this.settings.subdomainGrouping) {
        const parts = host.split('.');
        const doubleTlds = ['com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'co.uk', 'org.uk', 'ac.uk', 'co.jp'];
        const lastTwo = parts.slice(-2).join('.');
        if (doubleTlds.includes(lastTwo) && parts.length > 3) {
          host = parts.slice(-3).join('.');
        } else if (!doubleTlds.includes(lastTwo) && parts.length > 2) {
          host = parts.slice(-2).join('.');
        }
      }
      return host;
    } catch {
      return null;
    }
  }

  // 🎓 智能判定是否属于学术科研平台/期刊 (多学科顶刊、出版集团、预印本、高校、元数据动态识别)
  isAcademicDomain(domain) {
    if (!domain) return false;
    const d = domain.toLowerCase();

    // 1. 用户自定义覆盖 (最高优先级)
    if (this.settings?.customCategories && this.settings.customCategories[d]) {
      return this.settings.customCategories[d] === 'academic';
    }

    // 2. 页面元数据动态探测成果缓存 (通过 Content Script 检测到 DOI/Citation Meta 的站点)
    if (this.dynamicAcademicDomains && this.dynamicAcademicDomains.has(d)) {
      return true;
    }

    // 3. 全球高校、科研院所顶级域名与组织后缀通用正则
    // 覆盖: .edu, .edu.cn, .ac.uk, .ac.jp, .ac.kr, .edu.hk, .edu.tw, .edu.sg, .edu.au, .ac.in, .res.in, .cas.cn, .cstnet.cn 等
    if (
      /(\.edu|\.ac)(\.[a-z]{2,3})?$/i.test(d) ||
      /\.(cas|cstnet)\.cn$/i.test(d) ||
      /\.res\.in$/i.test(d) ||
      /^(uni-|univ-)/i.test(d)
    ) {
      return true;
    }

    // 4. 国际与国内主流学术期刊出版商、预印本库、文献检索、顶会及科研工具库
    const academicPublishers = [
      // 顶级多学科与医学/生命科学期刊出版商 (Top Journals & Medical/Life Sciences)
      'nature.com', 'science.org', 'sciencemag.org', 'cell.com', 'thelancet.com', 'nejm.org',
      'jamanetwork.com', 'bmj.com', 'pnas.org', 'plos.org', 'elifesciences.org', 'biomedcentral.com',
      // 全球主流综合学术出版集团 (Major International Publishers)
      'sciencedirect.com', 'elsevier.com', 'springer.com', 'springeropen.com', 'link.springer.com',
      'wiley.com', 'onlinelibrary.wiley.com', 'oup.com', 'academic.oup.com', 'cambridge.org',
      'tandfonline.com', 'sagepub.com', 'emerald.com', 'degruyter.com', 'brill.com', 'karger.com',
      'liebertpub.com', 'worldscientific.com', 'thieme-connect.com', 'thieme.com', 'portlandpress.com',
      'edpsciences.org', 'mdpi.com', 'frontiersin.org', 'hindawi.com', 'benthamscience.com',
      'royalsocietypublishing.org', 'annualreviews.org',
      // 理工类顶尖学会与出版社 (STEM Societies)
      'ieee.org', 'ieeexplore.ieee.org', 'acm.org', 'dl.acm.org', 'iop.org', 'iopscience.iop.org',
      'aps.org', 'journals.aps.org', 'acs.org', 'pubs.acs.org', 'rsc.org', 'pubs.rsc.org',
      'aip.org', 'pubs.aip.org', 'siam.org', 'ams.org', 'opticaopen.org',
      // 预印本与开放仓储系统 (Preprints & Repositories)
      'arxiv.org', 'ar5iv.labs.arxiv.org', 'biorxiv.org', 'medrxiv.org', 'chemrxiv.org', 'ssrn.com',
      'osf.io', 'researchsquare.com', 'techrxiv.org', 'preprints.org', 'zenodo.org', 'figshare.com',
      'datadryad.org', 'hal.science', 'archives-ouvertes.fr', 'philarchive.org', 'socarxiv.org', 'lingbuzz.net',
      // 文献索引、引文网络与智能科研引擎 (Indexing, Citations & AI Discovery)
      'scholar.google.com', 'scholar.google.cn', 'ncbi.nlm.nih.gov', 'pubmed.gov', 'europepmc.org',
      'semanticscholar.org', 'webofscience.com', 'clarivate.com', 'scopus.com', 'dimensions.ai',
      'crossref.org', 'doaj.org', 'dblp.org', 'openalex.org', 'lens.org', 'scite.ai', 'connectedpapers.com',
      'researchrabbit.ai', 'researchrabbitapp.com', 'litmaps.com', 'consensus.app', 'elicit.org', 'elicit.com',
      'scispace.com', 'typeset.io', 'undermind.ai', 'researchgate.net', 'academia.edu', 'jstor.org',
      'muse.jhu.edu', 'openreview.net', 'arxiv-vanity.com',
      // 中文核心期刊与国家科技数据库 (Chinese Academic & Research Portals)
      'cnki.net', 'cnki.com.cn', 'wanfangdata.com.cn', 'wanfangdata.com', 'cqvip.com', 'cqvip.net',
      'chaoxing.com', 'duxiu.com', 'cas.cn', 'cas.ac.cn', 'nstl.gov.cn', 'sciencenet.cn', 'cspm.com.cn',
      'cssci.nju.edu.cn', 'xueshu.baidu.com',
      // 计算机与人工智能顶会 (Top CS/AI Conferences)
      'neurips.cc', 'icml.cc', 'iclr.cc', 'cvpr.thecvf.com', 'aclweb.org', 'usenix.org', 'distill.pub',
      'paperswithcode.com', 'wandb.ai', 'huggingface.co',
      // 学术写作、公式排版与文献管理 (Academic Writing & Reference Tools)
      'overleaf.com', 'zotero.org', 'mendeley.com', 'mathpix.com', 'wolframalpha.com', 'chatpdf.com',
      'notebooklm.google', 'notebooklm.google.com', 'deepl.com', 'quillbot.com', 'grammarly.com',
      // 前沿 AI 科研大模型辅助 (Research Large Models)
      'chatgpt.com', 'openai.com', 'claude.ai', 'anthropic.com', 'deepseek.com', 'kimi.ai', 'moonshot.cn',
      'perplexity.ai', 'poe.com', 'groq.com', 'openrouter.ai', 'doubao.com', 'yuanbao.tencent.com'
    ];

    return academicPublishers.some(p => d === p || d.endsWith('.' + p));
  }

  // 自动推断网站分类 (基于常用学术、开发、娱乐网站数据库)
  getDomainCategory(domain) {
    if (!domain) return 'other';
    
    if (this.settings.customCategories && this.settings.customCategories[domain]) {
      return this.settings.customCategories[domain];
    }

    if (this.isAcademicDomain(domain)) {
      return 'academic';
    }

    const categories = {
      work: [
        'github.com', 'stackoverflow.com', 'gitee.com', 'v2ex.com', 'juejin.cn',
        'csdn.net', 'cnblogs.com', 'gitlab.com', 'notion.so', 'feishu.cn',
        'dingtalk.com', 'docs.qq.com', 'yuque.com', 'segmentfault.com', 'leetcode.cn',
        'leetcode.com', 'w3schools.com', 'w3school.com.cn', 'developer.mozilla.org', 'figma.com', 'npmjs.com',
        'github.io', 'gitee.io', 'replicate.com', 'modal.com', 'kaggle.com', 'replit.com', 'codepen.io'
      ],
      social: [
        'weibo.com', 'twitter.com', 'x.com', 'facebook.com', 'instagram.com',
        'linkedin.com', 'reddit.com', 'tieba.baidu.com', 'douban.com', 'xiaohongshu.com',
        'qq.com', 'weixin.qq.com', 'threads.net', 'discord.com'
      ],
      video: [
        'youtube.com', 'bilibili.com', 'netflix.com', 'iqiyi.com', 'v.qq.com',
        'youku.com', 'tiktok.com', 'douyin.com', 'twitch.tv', 'kuaishou.com',
        'mgtv.com', 'acfun.cn'
      ],
      shopping: [
        'taobao.com', 'jd.com', 'tmall.com', 'pinduoduo.com', 'amazon.com',
        'vip.com', 'suning.com', 'xianyu.com', 'ebay.com'
      ],
      news: [
        'zhihu.com', 'news.qq.com', 'toutiao.com', '163.com', 'sina.com.cn',
        'hupu.com', 'sspai.com', '36kr.com', 'ithome.com', 'solidot.org',
        'bbc.com', 'cnn.com', 'wsj.com'
      ]
    };

    for (const [cat, domains] of Object.entries(categories)) {
      if (domains.some(d => domain === d || domain.endsWith('.' + d))) {
        return cat;
      }
    }

    return 'other';
  }

  async initSettings() {
    try {
      const result = await chrome.storage.local.get(['timer_settings', 'timer_last_date']);
      if (result.timer_settings) {
        this.settings = { ...this.defaultSettings, ...result.timer_settings };
      } else {
        await chrome.storage.local.set({ timer_settings: this.defaultSettings });
      }
      const dynRes = await chrome.storage.local.get(['timer_dynamic_academic_domains']);
      if (Array.isArray(dynRes.timer_dynamic_academic_domains)) {
        dynRes.timer_dynamic_academic_domains.forEach(d => this.dynamicAcademicDomains.add(d));
      }

      // 🛡️ 启动跨日检查：对比持久化保存的上次记录日期
      // 无论浏览器关闭了多久（哪怕数天），只要跨过了零点，启动时立即执行跨日自动重置与归档
      const today = this.getTodayKey();
      const lastDate = result.timer_last_date;
      if (!lastDate) {
        await chrome.storage.local.set({ timer_last_date: today });
      } else if (lastDate !== today) {
        console.log(`[网站统计] 启动检测到跨日 (${lastDate} -> ${today})，执行每日自动重置`);
        await this.performDailyRollover(lastDate, today);
      }
    } catch (e) {
      console.error('初始化设置失败:', e);
    }
  }

  isBlacklisted(domain) {
    if (!domain) return true;
    if (this.settings.isPaused) return true;
    return this.settings.blackList.some(item => {
      const trimmed = item.trim().toLowerCase();
      return trimmed && (domain.toLowerCase() === trimmed || domain.toLowerCase().includes(trimmed));
    });
  }

  initializeEventListeners() {
    chrome.tabs.onActivated.addListener((activeInfo) => {
      this.handleTabChange(activeInfo.tabId);
    });

    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status === 'complete' && tab.active) {
        this.handleTabChange(tabId);
      }
    });

    chrome.windows.onFocusChanged.addListener((windowId) => {
      if (windowId === chrome.windows.WINDOW_ID_NONE) {
        this.handleWindowBlur();
      } else {
        this.handleWindowFocus(windowId);
      }
    });

    chrome.idle.onStateChanged.addListener((state) => {
      this.handleIdleStateChange(state);
    });

    chrome.idle.setDetectionInterval(60);

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.timer_settings) {
          this.settings = { ...this.defaultSettings, ...changes.timer_settings.newValue };
        }
        const today = this.getTodayKey();
        if (changes[today] || changes.timer_settings) {
          this.updateBadge();
        }
      }
    });

    if (chrome.alarms) {
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === 'pomodoro_timer') {
          this.handlePomodoroComplete();
        } else if (alarm.name === 'daily_midnight_alarm') {
          console.log('[网站统计] 触发每日凌晨自动重置 Alarm');
          this.handleMidnightAlarm();
        } else if (alarm.name === 'timer_heartbeat') {
          this.checkDailyRollover();
          this.forceSave();
        }
      });
    }

    if (chrome.commands) {
      chrome.commands.onCommand.addListener((command) => {
        if (command === 'open-focus-mode') {
          chrome.windows.create({
            url: 'focus.html',
            type: 'popup',
            state: 'fullscreen'
          });
        }
      });
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message) return true;

      if (message.type === 'PAGE_ACTIVITY_STATUS') {
        if (message.data && sender.tab && this.activeTabInfo && sender.tab.id === this.activeTabInfo.tabId) {
          if (message.data.title) {
            this.activeTabInfo.title = message.data.title;
          }
          if (message.data.isAcademic && this.activeTabInfo.domain) {
            const dom = this.activeTabInfo.domain;
            if (!this.dynamicAcademicDomains.has(dom)) {
              this.dynamicAcademicDomains.add(dom);
              chrome.storage.local.set({
                timer_dynamic_academic_domains: Array.from(this.dynamicAcademicDomains)
              }).catch(() => {});
            }
          }
          if (message.data.isActive) {
            this.lastHeartbeatTime = Date.now();
            if (!this.isUserActive) {
              this.isUserActive = true;
              this.lastActiveTime = Date.now();
            }
          } else {
            if (this.isUserActive) {
              this.saveTimeSpent(true);
              this.isUserActive = false;
              this.lastActiveTime = null;
              this.lastHeartbeatTime = null;
            }
          }
        }
        sendResponse({ success: true });
      } else if (message.type === 'GET_TRACKER_STATUS') {
        sendResponse({
          success: true,
          isUserActive: this.isUserActive,
          lastHeartbeatTime: this.lastHeartbeatTime,
          activeDomain: this.activeTabInfo?.domain || null
        });
        return true;
      } else if (message.type === 'POMODORO_SET_PRESET') {
        this.setPomodoroPreset(message.mins).then(() => sendResponse({ success: true }));
        return true;
      } else if (message.type === 'POMODORO_TOGGLE') {
        this.togglePomodoro().then(() => sendResponse({ success: true }));
        return true;
      } else if (message.type === 'POMODORO_RESET') {
        this.resetPomodoro().then(() => sendResponse({ success: true }));
        return true;
      }
      return true;
    });
  }

  async handleTabChange(tabId) {
    if (this.activeTabInfo && this.isUserActive) {
      await this.saveTimeSpent(true);
    }

    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.url) {
        const domain = this.extractDomain(tab.url);
        
        if (domain && !this.isBlacklisted(domain)) {
          await this.recordVisit(domain, tab.title);
          this.activeTabInfo = {
            domain: domain,
            url: tab.url,
            title: tab.title,
            tabId: tab.id
          };
          this.lastActiveTime = Date.now();
          this.lastHeartbeatTime = Date.now();
          this.isUserActive = true;

          if (this.pomodoro && this.pomodoro.isRunning && !this.pomodoro.isPaused && this.settings.pomoBlockDistract) {
            const cat = this.getDomainCategory(domain);
            if (['video', 'social', 'shopping', 'news'].includes(cat)) {
              this.sendInPageBanner(domain, 0, 0, 100);
              this.sendNotification(
                '🛡️ 专注钟进行时防打扰提醒',
                `您当前正处于 ${this.pomodoro.durationMins} 分钟论文研读专注钟阶段，建议专注于科研与写作！`
              );
            }
          }
        } else {
          this.activeTabInfo = null;
          this.lastActiveTime = null;
        }
      } else {
        this.activeTabInfo = null;
        this.lastActiveTime = null;
      }
    } catch (error) {
      this.activeTabInfo = null;
      this.lastActiveTime = null;
    }
  }

  handleWindowBlur() {
    this.isUserActive = false;
    this.continuousActiveTime = 0;
    this.saveTimeSpent(true);
  }

  async handleWindowFocus(windowId) {
    this.isUserActive = true;
    try {
      const tabs = await chrome.tabs.query({ active: true, windowId: windowId });
      if (tabs.length > 0) {
        await this.handleTabChange(tabs[0].id);
      }
    } catch (error) {
      console.log('获取活动标签页失败:', error);
    }
  }

  handleIdleStateChange(state) {
    if (state === 'idle' || state === 'locked') {
      this.isUserActive = false;
      this.continuousActiveTime = 0;
      this.saveTimeSpent(true);
    } else if (state === 'active') {
      this.isUserActive = true;
      this.lastActiveTime = Date.now();
      chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => {
        if (tabs && tabs.length > 0) {
          this.handleTabChange(tabs[0].id);
        }
      }).catch(() => {});
    }
  }

  splitDurationByHourAndDay(startTime, endTime) {
    const chunks = [];
    let curr = startTime;
    while (curr < endTime) {
      const d = new Date(curr);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateKey = `${year}-${month}-${day}`;
      const hour = d.getHours();

      const nextHour = new Date(d);
      nextHour.setMinutes(0, 0, 0);
      nextHour.setHours(nextHour.getHours() + 1);

      const chunkEnd = Math.min(endTime, nextHour.getTime());
      const durationMs = chunkEnd - curr;

      if (durationMs > 0) {
        chunks.push({ dateKey, hour, durationMs });
      }
      curr = chunkEnd;
    }
    return chunks;
  }

  async saveTimeSpent(isFlush = false) {
    if (!this.activeTabInfo || !this.lastActiveTime || this.settings.isPaused) {
      return;
    }

    // 🛡️ 心跳保护：如果距离上一次页面活跃心跳超过 45 秒，说明用户停止了交互或离开电脑，直接终止本次挂线计时
    // 切换标签页刷盘时 (!isFlush) 判定心跳超时，用户主动切换触发的 flush 应当保留
    if (!isFlush && this.lastHeartbeatTime && (Date.now() - this.lastHeartbeatTime > 45000)) {
      this.isUserActive = false;
      this.lastActiveTime = null;
      this.lastHeartbeatTime = null;
      return;
    }

    const activeTab = { ...this.activeTabInfo };
    const domain = activeTab.domain;
    if (!domain || this.isBlacklisted(domain)) {
      return;
    }

    const rawTitle = activeTab.title || domain;
    const tabTitle = String(rawTitle).trim().slice(0, 120);
    const now = Date.now();
    const startTime = this.lastActiveTime;
    const timeSpent = now - startTime;
    // 切换标签页/窗口失焦时，>=1000ms 均入库避免丢失查阅碎片时长；常规心跳保存则遵从设置阈值
    const threshold = isFlush ? 1000 : (this.settings.minTimeThreshold || 5000);

    // 🛡️ 强制防离线防休眠心跳保护：
    // 如果两次统计记录之间跨度超过 2 分钟 (120,000 ms)，说明中间电脑处于睡眠/关屏/后台挂起状态，
    // 必须直接丢弃该段空转虚假时长，重置连续专注计时基准，防止将过夜休眠误算为网站使用时长！
    if (timeSpent > 120000) {
      this.continuousActiveTime = 0;
      this.lastActiveTime = now;
      await this.checkDailyRollover();
      return;
    }

    if (timeSpent < threshold) {
      return;
    }

    this.lastActiveTime = now;
    this.isSaving = true;

    return this.runInStorageQueue(async () => {
      try {
        this.continuousActiveTime += timeSpent;
        this.checkBreakReminder();

        const today = this.getTodayKey();
        if (today !== this.currentDay) {
          await this.performDailyRollover(this.currentDay, today);
        }

        const chunks = this.splitDurationByHourAndDay(startTime, now);
        let hasTodayChunk = false;

        for (const chunk of chunks) {
          const { dateKey, hour, durationMs } = chunk;
          const result = await chrome.storage.local.get([dateKey]);
          const dayData = (result && typeof result[dateKey] === 'object' && result[dateKey] !== null)
            ? result[dateKey]
            : {};

          if (!dayData[domain] || typeof dayData[domain] !== 'object') {
            dayData[domain] = {
              timeSpent: 0,
              lastTitle: tabTitle,
              visits: 1,
              lastVisitTime: now,
              category: this.getDomainCategory(domain),
              hourlyUsage: new Array(24).fill(0)
            };
          }

          if (!Array.isArray(dayData[domain].hourlyUsage) || dayData[domain].hourlyUsage.length !== 24) {
            dayData[domain].hourlyUsage = new Array(24).fill(0);
          }
          dayData[domain].category = this.getDomainCategory(domain);

          dayData[domain].timeSpent = (dayData[domain].timeSpent || 0) + durationMs;
          dayData[domain].hourlyUsage[hour] = (dayData[domain].hourlyUsage[hour] || 0) + durationMs;
          dayData[domain].lastTitle = tabTitle;
          dayData[domain].lastVisit = now;

          if (!Array.isArray(dayData._timeline)) {
            dayData._timeline = [];
          }

          const category = this.getDomainCategory(domain);
          const timeString = new Date(now).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
          const lastEvent = dayData._timeline[dayData._timeline.length - 1];

          const cleanUrl = activeTab.url ? String(activeTab.url).slice(0, 300) : '';

          if (lastEvent && lastEvent.domain === domain && (now - (lastEvent.timestamp || 0) < 120000)) {
            lastEvent.durationMs = (lastEvent.durationMs || 0) + durationMs;
            lastEvent.timestamp = now;
            if (cleanUrl) lastEvent.url = cleanUrl;
            if (tabTitle) lastEvent.title = tabTitle;
          } else {
            dayData._timeline.push({
              date: dateKey,
              time: timeString,
              timestamp: now,
              domain: domain,
              url: cleanUrl,
              title: tabTitle,
              durationMs: durationMs,
              category: category
            });

            if (dayData._timeline.length > 100) {
              dayData._timeline.shift();
            }
          }

          await chrome.storage.local.set({ [dateKey]: dayData });

          // 核心修复：仅对属于当天的统计块执行角标更新与每日限额判定
          // 彻底防止昨日跨日时间块污染今日 Badge 与今日限额！
          if (dateKey === today) {
            hasTodayChunk = true;
            this.updateBadge(dayData);
            this.checkLimits(domain, dayData);
          }
        }

        // 如果本次保存的所有分块均属于昨日，确保今日角标依然正确展示今日实际数据
        if (!hasTodayChunk) {
          this.updateBadge();
        }
      } catch (error) {
        console.error('保存时间数据失败:', error);
      } finally {
        this.isSaving = false;
      }
    });
  }

  checkBreakReminder() {
    const reminderMins = this.settings.breakReminderMins || 0;
    if (reminderMins <= 0) return;

    const thresholdMs = reminderMins * 60000;
    const todayKey = this.getTodayKey();
    const notified = this.settings.notifiedLimits || {};
    const breakKey = `${todayKey}_break_${Math.floor(this.continuousActiveTime / thresholdMs)}`;

    if (this.continuousActiveTime >= thresholdMs && !notified[breakKey]) {
      this.sendNotification(
        '🍵 连续上网护眼提醒',
        `您已连续专注浏览网页 ${reminderMins} 分钟！建议站起来活动身体，远眺放松眼睛。`
      );
      notified[breakKey] = true;
      this.settings.notifiedLimits = notified;
      chrome.storage.local.set({ timer_settings: { ...this.settings, notifiedLimits: notified } });
    }
  }

  async recordVisit(domain, title) {
    if (this.isBlacklisted(domain) || this.settings.isPaused) return;

    return this.runInStorageQueue(async () => {
      const today = this.getTodayKey();
      try {
        const result = await chrome.storage.local.get([today]);
        const todayData = (result && typeof result[today] === 'object' && result[today] !== null)
          ? result[today]
          : {};

        const cleanTitle = String(title || domain).trim().slice(0, 120);

        if (!todayData[domain] || typeof todayData[domain] !== 'object') {
          todayData[domain] = {
            timeSpent: 0,
            lastTitle: cleanTitle,
            visits: 1,
            lastVisitTime: Date.now(),
            category: this.getDomainCategory(domain),
            hourlyUsage: new Array(24).fill(0)
          };
        } else {
          const timeSinceLastVisit = Date.now() - (todayData[domain].lastVisitTime || 0);
          if (timeSinceLastVisit > 300000) {
            todayData[domain].visits = (todayData[domain].visits || 0) + 1;
            todayData[domain].lastVisitTime = Date.now();
          }
          todayData[domain].lastTitle = cleanTitle;
        }

        await chrome.storage.local.set({ [today]: todayData });
      } catch (error) {
        console.error('记录访问失败:', error);
      }
    });
  }

  checkLimits(domain, todayData) {
    if (!todayData || typeof todayData !== 'object') return;
    const limits = this.settings.dailyLimits || {};
    const todayKey = this.getTodayKey();
    const notified = this.settings.notifiedLimits || {};

    if (limits.global && limits.global > 0) {
      let totalMs = 0;
      Object.entries(todayData).forEach(([k, d]) => {
        if (k !== '_timeline' && d && typeof d === 'object') totalMs += (d.timeSpent || 0);
      });
      
      const globalNotifiedKey = `${todayKey}_global`;
      if (totalMs >= limits.global && !notified[globalNotifiedKey]) {
        this.sendNotification(
          '⏰ 每日浏览时长达到上限',
          `您今日的网页浏览总时长已达到 ${(limits.global / 3600000).toFixed(1)} 小时限制！`
        );
        notified[globalNotifiedKey] = true;
        this.settings.notifiedLimits = notified;
        chrome.storage.local.set({ timer_settings: { ...this.settings, notifiedLimits: notified } });
      }
    }

    if (limits.domains && limits.domains[domain]) {
      const domainLimitMs = limits.domains[domain];
      const domainSpentMs = todayData[domain]?.timeSpent || 0;
      const pct = Math.floor((domainSpentMs / domainLimitMs) * 100);

      const warn80Key = `${todayKey}_${domain}_80`;
      if (pct >= 80 && pct < 100 && !notified[warn80Key]) {
        this.sendInPageBanner(domain, Math.round(domainSpentMs / 60000), Math.round(domainLimitMs / 60000), pct);
        notified[warn80Key] = true;
        this.settings.notifiedLimits = notified;
        chrome.storage.local.set({ timer_settings: { ...this.settings, notifiedLimits: notified } });
      }

      const domainNotifiedKey = `${todayKey}_${domain}`;
      if (domainSpentMs >= domainLimitMs && !notified[domainNotifiedKey]) {
        this.sendNotification(
          `🛑 网站限额提醒: ${domain}`,
          `您在 ${domain} 的浏览时长已达到 ${(domainLimitMs / 60000).toFixed(0)} 分钟限制！`
        );
        this.sendInPageBanner(domain, Math.round(domainSpentMs / 60000), Math.round(domainLimitMs / 60000), 100);
        notified[domainNotifiedKey] = true;
        this.settings.notifiedLimits = notified;
        chrome.storage.local.set({ timer_settings: { ...this.settings, notifiedLimits: notified } });
      }
    }
  }

  sendInPageBanner(domain, currentMins, limitMins, percent) {
    if (this.activeTabInfo && this.activeTabInfo.tabId) {
      chrome.tabs.sendMessage(this.activeTabInfo.tabId, {
        type: 'SHOW_LIMIT_BANNER',
        domain: domain,
        currentMins: currentMins,
        limitMins: limitMins,
        percent: percent
      }).catch(() => {});
    }
  }

  sendNotification(title, message) {
    if (chrome.notifications) {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: title,
        message: message,
        priority: 2
      });
    }
  }

  async updateBadge(todayData = null) {
    try {
      if (this.settings.isPaused) {
        chrome.action.setBadgeText({ text: 'PAUSE' });
        chrome.action.setBadgeBackgroundColor({ color: '#757575' });
        return;
      }

      if (!todayData) {
        const today = this.getTodayKey();
        const result = await chrome.storage.local.get([today]);
        todayData = result[today] || {};
      }

      if (typeof todayData !== 'object' || todayData === null) {
        todayData = {};
      }

      let totalMs = 0;
      Object.entries(todayData).forEach(([k, d]) => {
        if (k !== '_timeline' && d && typeof d === 'object') totalMs += (d.timeSpent || 0);
      });

      if (totalMs === 0) {
        chrome.action.setBadgeText({ text: '' });
        return;
      }

      const totalMinutes = Math.floor(totalMs / 60000);
      let text = '';
      if (totalMinutes < 60) {
        text = `${totalMinutes}m`;
      } else {
        const hours = (totalMinutes / 60).toFixed(1);
        text = `${hours}h`;
      }

      chrome.action.setBadgeText({ text: text });
      // 如果当前正处于学术科研网站，Badge 高亮显示高贵的学术紫色 (#8b5cf6)；否则为活力橙 (#ff5722)
      const currentCat = this.activeTabInfo?.domain ? this.getDomainCategory(this.activeTabInfo.domain) : 'other';
      const badgeColor = (currentCat === 'academic') ? '#8b5cf6' : '#ff5722';
      chrome.action.setBadgeBackgroundColor({ color: badgeColor });
    } catch (e) {
      // 忽略 Badge 更新异常
    }
  }

  async resetDailyData() {
    try {
      const result = await chrome.storage.local.get(null);
      if (!result) return;
      const keys = Object.keys(result);
      const dateKeys = keys.filter(key => /^\d{4}-\d{2}-\d{2}$/.test(key));
      
      const retentionDays = this.settings.retentionDays || 90;
      if (retentionDays > 0) {
        const cutoffDateObj = new Date();
        cutoffDateObj.setDate(cutoffDateObj.getDate() - retentionDays);
        const year = cutoffDateObj.getFullYear();
        const month = String(cutoffDateObj.getMonth() + 1).padStart(2, '0');
        const day = String(cutoffDateObj.getDate()).padStart(2, '0');
        const cutoffDate = `${year}-${month}-${day}`;
        
        const keysToRemove = dateKeys.filter(key => key < cutoffDate);
        if (keysToRemove.length > 0) {
          await chrome.storage.local.remove(keysToRemove);
          console.log(`按 ${retentionDays} 天保留策略清理老旧数据:`, keysToRemove);
        }
      }
    } catch (error) {
      console.error('重置与清理数据失败:', error);
    }
  }

  async forceSave() {
    if (this.isUserActive && this.activeTabInfo && this.lastActiveTime && !this.settings.isPaused) {
      await this.saveTimeSpent();
    }
    // 检查专注钟休眠恢复后的过期状态
    if (this.pomodoro && this.pomodoro.isRunning && !this.pomodoro.isPaused && this.pomodoro.endTime) {
      if (Date.now() >= this.pomodoro.endTime) {
        await this.handlePomodoroComplete();
      }
    }
  }

  async initPomodoro() {
    try {
      const res = await chrome.storage.local.get(['pomodoro_state']);
      if (res.pomodoro_state) {
        this.pomodoro = res.pomodoro_state;
        if (this.pomodoro.isRunning && !this.pomodoro.isPaused && this.pomodoro.endTime) {
          const remain = Math.max(0, Math.ceil((this.pomodoro.endTime - Date.now()) / 1000));
          if (remain <= 0) {
            await this.handlePomodoroComplete();
          }
        }
      } else {
        this.pomodoro = {
          isRunning: false,
          isPaused: false,
          durationMins: 25,
          remainingSecs: 1500,
          endTime: null
        };
        await chrome.storage.local.set({ pomodoro_state: this.pomodoro });
      }
    } catch (e) {
      console.error('初始化番茄钟状态失败:', e);
    }
  }

  async setPomodoroPreset(mins) {
    if (chrome.alarms) {
      chrome.alarms.clear('pomodoro_timer');
    }
    this.pomodoro = {
      isRunning: false,
      isPaused: false,
      durationMins: mins,
      remainingSecs: mins * 60,
      endTime: null
    };
    await chrome.storage.local.set({ pomodoro_state: this.pomodoro });
  }

  async togglePomodoro() {
    if (this.pomodoro.isRunning && !this.pomodoro.isPaused) {
      if (chrome.alarms) {
        chrome.alarms.clear('pomodoro_timer');
      }
      if (this.pomodoro.endTime) {
        const remain = Math.max(0, Math.ceil((this.pomodoro.endTime - Date.now()) / 1000));
        this.pomodoro.remainingSecs = remain;
      }
      this.pomodoro.isRunning = false;
      this.pomodoro.isPaused = true;
      this.pomodoro.endTime = null;
    } else {
      const remainMs = (this.pomodoro.remainingSecs || (this.pomodoro.durationMins * 60)) * 1000;
      const endTime = Date.now() + remainMs;
      this.pomodoro.isRunning = true;
      this.pomodoro.isPaused = false;
      this.pomodoro.endTime = endTime;

      if (chrome.alarms) {
        chrome.alarms.create('pomodoro_timer', { when: endTime });
      }
    }
    await chrome.storage.local.set({ pomodoro_state: this.pomodoro });
  }

  async resetPomodoro() {
    if (chrome.alarms) {
      chrome.alarms.clear('pomodoro_timer');
    }
    const mins = this.pomodoro?.durationMins || 25;
    this.pomodoro = {
      isRunning: false,
      isPaused: false,
      durationMins: mins,
      remainingSecs: mins * 60,
      endTime: null
    };
    await chrome.storage.local.set({ pomodoro_state: this.pomodoro });
  }

  async handleMidnightAlarm() {
    const today = this.getTodayKey();
    const prevDay = this.currentDay;
    // 1. 如果当前有正在活跃的标签页，先将零点前的时长封存并入库至昨日
    if (this.isUserActive && this.activeTabInfo && this.lastActiveTime && !this.settings.isPaused) {
      await this.saveTimeSpent(true);
    }
    // 2. 检查并执行跨日平滑重置 (若 saveTimeSpent 已执行跨日重置则自动跳过)
    await this.checkDailyRollover();
    // 3. 预约下一个零点定时器
    this.scheduleMidnightAlarm();
  }

  async checkDailyRollover() {
    const today = this.getTodayKey();
    if (today !== this.currentDay) {
      const prevDay = this.currentDay;
      console.log(`[网站统计] 检测到日期变更 (${prevDay} -> ${today})，执行每日跨日重置`);
      await this.performDailyRollover(prevDay, today);
      this.scheduleMidnightAlarm();
    }
  }

  async performDailyRollover(prevDay, today) {
    // 🛡️ 幂等保护：今日如果已经执行过跨日重置，无需重复触发
    if (this.lastRolloverDate === today) {
      return;
    }
    return this.runInStorageQueue(async () => {
      if (this.lastRolloverDate === today) {
        return;
      }
      this.lastRolloverDate = today;
      try {
        console.log(`[网站统计] 执行每日凌晨自动重置流程 (${prevDay} -> ${today})...`);
        this.currentDay = today;
        this.continuousActiveTime = 0;

        // 如果用户当前正在活跃浏览，重置计时基准为当前时间，之后产生的时长完整归入今日
        if (this.isUserActive) {
          this.lastActiveTime = Date.now();
          this.lastHeartbeatTime = Date.now();
        }

        // 清空每日限额通知记录并更新持久化标记
        if (this.settings) {
          this.settings.notifiedLimits = {};
          await chrome.storage.local.set({
            timer_settings: this.settings,
            timer_last_date: today
          });
        } else {
          await chrome.storage.local.set({ timer_last_date: today });
        }

        // 按保留策略清理老旧历史数据
        await this.resetDailyData();

        // 将今日角标重置清空（0 分钟）
        await this.updateBadge({});

        // 向所有已打开的页面（Popup, Focus等）广播跨日重置事件
        chrome.runtime.sendMessage({
          type: 'DATE_ROLLOVER',
          previousDate: prevDay,
          currentDate: today
        }).catch(() => {});
        console.log(`[网站统计] 每日凌晨自动重置已完成，今日 (${today}) 统计周期已就绪。`);
      } catch (err) {
        console.error('执行每日跨日重置流程异常:', err);
      }
    });
  }

  async handlePomodoroComplete() {
    if (chrome.alarms) {
      chrome.alarms.clear('pomodoro_timer');
    }
    const mins = this.pomodoro?.durationMins || 25;
    this.pomodoro = {
      isRunning: false,
      isPaused: false,
      durationMins: mins,
      remainingSecs: mins * 60,
      endTime: null
    };
    await chrome.storage.local.set({ pomodoro_state: this.pomodoro });

    this.sendNotification(
      '🎉 番茄钟专注完成！',
      `您已成功完成 ${mins} 分钟科研专注！研读辛苦了，建议休息放松一下眼睛。`
    );
  }
}

const websiteTimer = new WebsiteTimer();

setInterval(() => {
  websiteTimer.checkDailyRollover();
  websiteTimer.forceSave();
}, 15000);

chrome.runtime.onStartup.addListener(async () => {
  console.log('网站使用时长统计器已启动');
  websiteTimer.setupAlarms();
  await websiteTimer.checkDailyRollover();
  await websiteTimer.resetDailyData();
  websiteTimer.syncCurrentActiveTab();
});

chrome.runtime.onInstalled.addListener(async () => {
  console.log('网站使用时长统计器已安装/重载');
  websiteTimer.setupAlarms();
  await websiteTimer.checkDailyRollover();
  await websiteTimer.resetDailyData();
  websiteTimer.syncCurrentActiveTab();
});