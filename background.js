// 网站使用时长统计后台脚本 (博士科研专属增强版)
importScripts('shared/domainRules.js');

const SESSION_KEY = 'timer_active_session';
const MAX_UNSAVED_GAP_MS = 120000;
const TIMELINE_LIMIT = 400;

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
    this.queueDepth = 0;
    this.lastRolloverDate = null;
    this.dynamicAcademicDomains = new Set();
    this.pomodoro = null;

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
      siteNotes: {},
      siteTags: {},
      weeklyAcademicGoalHours: 20,
      theme: 'sunset'
    };

    this.settings = { ...this.defaultSettings };
    this.ready = this.bootstrap();
    this.setupAlarms();
    this.initializeEventListeners();
    this.ready.then(() => {
      this.updateBadge();
      this.syncCurrentActiveTab();
    });
  }

  async bootstrap() {
    await this.initSettings();
    await this.initPomodoro();
    await this.restoreSession();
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
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
    return nextMidnight.getTime();
  }

  scheduleMidnightAlarm() {
    if (!chrome.alarms) return;
    const when = this.getNextMidnightTimestamp();
    chrome.alarms.create('daily_midnight_alarm', { when });
  }

  async syncCurrentActiveTab() {
    try {
      if (this.settings.isPaused) return;
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tabs && tabs.length > 0 && tabs[0].id) {
        const win = await chrome.windows.get(tabs[0].windowId);
        if (win && win.focused) {
          await this.handleTabChange(tabs[0].id);
        }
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

  // 所有外部写入都排到同一条链上。队列内部要再写存储时，调用方应直接执行，不要再次入队。
  runInStorageQueue(task) {
    const job = this.storageQueue.then(async () => {
      this.queueDepth += 1;
      try {
        return await task();
      } finally {
        this.queueDepth -= 1;
      }
    });
    this.storageQueue = job.then(() => undefined, () => undefined);
    return job;
  }

  getPendingMs() {
    if (this.settings.isPaused || !this.isUserActive || !this.lastActiveTime || !this.activeTabInfo) return 0;
    const gap = Date.now() - this.lastActiveTime;
    if (gap <= 0) return 0;
    return Math.min(gap, MAX_UNSAVED_GAP_MS);
  }

  extractDomain(url) {
    const host = DomainRules.normalizeHost(DomainRules.recoverHttpUrl(url));
    if (!host || this.isBlacklisted(host)) return null;
    return DomainRules.collapseHost(host, !!this.settings.subdomainGrouping);
  }

  isAcademicDomain(domain) {
    return DomainRules.classifyDomain(domain, {
      customCategories: this.settings?.customCategories,
      dynamicAcademicDomains: this.dynamicAcademicDomains
    }) === 'academic';
  }

  getDomainCategory(domain) {
    return DomainRules.classifyDomain(domain, {
      customCategories: this.settings?.customCategories,
      dynamicAcademicDomains: this.dynamicAcademicDomains
    });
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
      this.dynamicAcademicDomains = new Set(
        Array.isArray(dynRes.timer_dynamic_academic_domains) ? dynRes.timer_dynamic_academic_domains : []
      );
      this.reconcileDynamicAcademic(false);

      const today = this.getTodayKey();
      const lastDate = result.timer_last_date;
      if (!lastDate) {
        await chrome.storage.local.set({ timer_last_date: today });
      } else if (lastDate !== today) {
        await this.performDailyRollover(lastDate, today);
      }
    } catch (e) {
      console.error('初始化设置失败:', e);
    }
  }

  reconcileDynamicAcademic(persist = true) {
    const custom = this.settings?.customCategories || {};
    let changed = false;
    Object.entries(custom).forEach(([domain, category]) => {
      if (category !== 'academic' && this.dynamicAcademicDomains.has(domain)) {
        this.dynamicAcademicDomains.delete(domain);
        changed = true;
      }
    });
    if (changed && persist) {
      chrome.storage.local.set({
        timer_dynamic_academic_domains: Array.from(this.dynamicAcademicDomains)
      }).catch(() => {});
    }
  }

  isBlacklisted(domain) {
    if (!domain) return true;
    return (this.settings.blackList || []).some((item) => DomainRules.matchesDomainRule(domain, item));
  }

  async patchSettings(partial) {
    const work = async () => {
      const res = await chrome.storage.local.get(['timer_settings']);
      const merged = { ...this.defaultSettings, ...(res.timer_settings || {}), ...partial };
      this.settings = merged;
      await chrome.storage.local.set({ timer_settings: merged });
    };
    if (this.queueDepth > 0) return work();
    return this.runInStorageQueue(work);
  }

  persistSession() {
    const payload = {
      domain: this.activeTabInfo?.domain || null,
      url: this.activeTabInfo?.url || '',
      title: this.activeTabInfo?.title || '',
      tabId: this.activeTabInfo?.tabId || null,
      lastActiveTime: this.lastActiveTime,
      lastHeartbeatTime: this.lastHeartbeatTime,
      isUserActive: this.isUserActive,
      continuousActiveTime: this.continuousActiveTime
    };
    chrome.storage.local.set({ [SESSION_KEY]: payload }).catch(() => {});
  }

  suspendTracking() {
    this.isUserActive = false;
    this.lastActiveTime = null;
    this.lastHeartbeatTime = null;
    this.persistSession();
  }

  async restoreSession() {
    try {
      const res = await chrome.storage.local.get([SESSION_KEY]);
      const session = res[SESSION_KEY];
      if (!session || !session.isUserActive || !session.lastActiveTime || !session.domain) return;
      if (this.settings.isPaused) {
        this.suspendTracking();
        return;
      }
      this.activeTabInfo = {
        domain: session.domain,
        url: session.url || '',
        title: session.title || session.domain,
        tabId: session.tabId
      };
      this.lastActiveTime = session.lastActiveTime;
      this.lastHeartbeatTime = session.lastHeartbeatTime || session.lastActiveTime;
      this.isUserActive = true;
      this.continuousActiveTime = session.continuousActiveTime || 0;
      await this.saveTimeSpent(true);
      this.suspendTracking();
    } catch (e) {
      console.error('恢复未落盘会话失败:', e);
    }
  }

  initializeEventListeners() {
    chrome.tabs.onActivated.addListener(async (activeInfo) => {
      try {
        const win = await chrome.windows.get(activeInfo.windowId);
        if (!win || !win.focused) return;
      } catch {
        return;
      }
      this.handleTabChange(activeInfo.tabId);
    });

    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
      if (changeInfo.status !== 'complete' || !tab.active) return;
      try {
        const win = await chrome.windows.get(tab.windowId);
        if (!win || !win.focused) return;
      } catch {
        return;
      }
      this.handleTabChange(tabId);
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
      if (area !== 'local') return;
      if (changes.timer_settings) {
        const wasPaused = !!this.settings.isPaused;
        const next = changes.timer_settings.newValue;
        if (!next) {
          this.settings = { ...this.defaultSettings };
          this.dynamicAcademicDomains = new Set();
          this.activeTabInfo = null;
          this.continuousActiveTime = 0;
          this.suspendTracking();
        } else {
          const wasGrouped = !!(changes.timer_settings.oldValue && changes.timer_settings.oldValue.subdomainGrouping);
          this.settings = { ...this.defaultSettings, ...next };
          this.reconcileDynamicAcademic(true);
          if (!wasGrouped && this.settings.subdomainGrouping) {
            this.regroupHistory();
          }
          if (!wasPaused && this.settings.isPaused) {
            this.saveTimeSpent(true);
          } else if (wasPaused && !this.settings.isPaused) {
            this.syncCurrentActiveTab();
          }
        }
      }
      if (changes.timer_dynamic_academic_domains) {
        const next = changes.timer_dynamic_academic_domains.newValue;
        this.dynamicAcademicDomains = new Set(Array.isArray(next) ? next : []);
        this.reconcileDynamicAcademic(false);
      }
      const today = this.getTodayKey();
      if (changes[today] || changes.timer_settings) {
        this.updateBadge();
      }
    });

    if (chrome.alarms) {
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === 'pomodoro_timer') {
          this.handlePomodoroComplete();
        } else if (alarm.name === 'daily_midnight_alarm') {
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
            url: chrome.runtime.getURL('focus.html'),
            type: 'normal',
            state: 'fullscreen'
          });
        }
      });
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message) return true;

      if (message.type === 'PAGE_ACTIVITY_STATUS') {
        this.handlePageActivity(message, sender);
        sendResponse({ success: true });
      } else if (message.type === 'GET_TRACKER_STATUS') {
        sendResponse({
          success: true,
          isUserActive: this.isUserActive && !this.settings.isPaused,
          isPaused: !!this.settings.isPaused,
          lastHeartbeatTime: this.lastHeartbeatTime,
          activeDomain: this.activeTabInfo?.domain || null,
          pendingMs: this.getPendingMs()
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
      } else if (message.type === 'TRACKER_RESET') {
        this.dynamicAcademicDomains = new Set();
        this.activeTabInfo = null;
        this.continuousActiveTime = 0;
        this.suspendTracking();
        sendResponse({ success: true });
      }
      return true;
    });
  }

  handlePageActivity(message, sender) {
    if (!message.data || !sender.tab || !this.lastTrackedTabId || sender.tab.id !== this.lastTrackedTabId) {
      return;
    }
    const reportedDomain = message.data.url ? this.extractDomain(message.data.url) : null;
    const blockedHost = message.data.url
      && !reportedDomain
      && DomainRules.normalizeHost(DomainRules.recoverHttpUrl(message.data.url));
    if (blockedHost) {
      const url = message.data.url;
      const title = message.data.title;
      const tabId = sender.tab.id;
      const isActive = !!message.data.isActive;
      this._navChain = (this._navChain || Promise.resolve())
        .then(() => this.followReportedNavigation(url, title, tabId, isActive))
        .catch((error) => console.error('页面内跳转结算失败:', error));
      return;
    }
    if (!this.activeTabInfo) {
      if (reportedDomain && message.data.isActive && !this.settings.isPaused) {
        const url = message.data.url;
        const title = message.data.title;
        const tabId = sender.tab.id;
        this._navChain = (this._navChain || Promise.resolve())
          .then(() => this.followReportedNavigation(url, title, tabId, true))
          .catch((error) => console.error('页面内跳转结算失败:', error));
      }
      return;
    }
    if (message.data.title) {
      this.activeTabInfo.title = message.data.title;
    }
    if (reportedDomain && reportedDomain !== this.activeTabInfo.domain) {
      const url = message.data.url;
      const title = message.data.title;
      const tabId = sender.tab.id;
      const isActive = !!message.data.isActive;
      this._navChain = (this._navChain || Promise.resolve())
        .then(() => this.followReportedNavigation(url, title, tabId, isActive))
        .catch((error) => console.error('页面内跳转结算失败:', error));
      return;
    }
    if (message.data.url) this.activeTabInfo.url = message.data.url;

    if (message.data.isAcademic && this.activeTabInfo.domain) {
      this.rememberDynamicAcademic(this.activeTabInfo.domain);
    }
    if (this.settings.isPaused) return;

    if (message.data.isActive) {
      this.lastHeartbeatTime = Date.now();
      if (!this.isUserActive || !this.lastActiveTime) {
        this.isUserActive = true;
        this.lastActiveTime = Date.now();
        this.persistSession();
      }
    } else if (this.lastActiveTime) {
      this.saveTimeSpent(true);
    }
  }

  rememberDynamicAcademic(domain) {
    if (!domain || this.dynamicAcademicDomains.has(domain) || this.dynamicAcademicDomains.size >= 300) return;
    const custom = this.settings?.customCategories?.[domain];
    if (custom !== undefined && custom !== 'academic') return;
    if (DomainRules.classifyBuiltIn(domain) !== 'other') return;
    this.dynamicAcademicDomains.add(domain);
    chrome.storage.local.set({
      timer_dynamic_academic_domains: Array.from(this.dynamicAcademicDomains)
    }).catch(() => {});
  }

  async followReportedNavigation(url, title, tabId, isActive) {
    const domain = this.extractDomain(url);
    if (!domain) {
      if (this.lastActiveTime) await this.saveTimeSpent(true);
      this.activeTabInfo = null;
      this.suspendTracking();
      return;
    }
    if (this.activeTabInfo && domain === this.activeTabInfo.domain) {
      if (url) this.activeTabInfo.url = url;
      if (title) this.activeTabInfo.title = title;
      return;
    }
    if (this.lastActiveTime) await this.saveTimeSpent(true);
    if (this.isBlacklisted(domain) || this.settings.isPaused) {
      this.activeTabInfo = null;
      this.suspendTracking();
      return;
    }
    await this.recordVisit(domain, title);
    this.activeTabInfo = { domain, url, title: title || domain, tabId };
    if (isActive && !this.settings.isPaused) {
      this.lastActiveTime = Date.now();
      this.lastHeartbeatTime = Date.now();
      this.isUserActive = true;
      this.persistSession();
    } else {
      this.suspendTracking();
    }
  }

  mergeDomainRecord(target, source, domain) {
    const base = target && typeof target === 'object' ? target : {
      timeSpent: 0,
      visits: 0,
      lastTitle: domain,
      category: this.getDomainCategory(domain),
      hourlyUsage: new Array(24).fill(0)
    };
    const hourly = new Array(24).fill(0);
    const left = Array.isArray(base.hourlyUsage) ? base.hourlyUsage : [];
    const right = Array.isArray(source.hourlyUsage) ? source.hourlyUsage : [];
    for (let hour = 0; hour < 24; hour++) hourly[hour] = (left[hour] || 0) + (right[hour] || 0);
    const lastVisit = Math.max(base.lastVisit || base.lastVisitTime || 0, source.lastVisit || source.lastVisitTime || 0);
    return {
      ...base,
      timeSpent: (base.timeSpent || 0) + (source.timeSpent || 0),
      visits: (base.visits || 0) + (source.visits || 0),
      lastTitle: source.lastTitle || base.lastTitle || domain,
      lastVisit: lastVisit || undefined,
      lastVisitTime: lastVisit || base.lastVisitTime,
      category: this.getDomainCategory(domain),
      hourlyUsage: hourly
    };
  }

  async regroupHistory() {
    return this.runInStorageQueue(async () => {
      const all = await chrome.storage.local.get(null);
      const updates = {};
      Object.keys(all).forEach((key) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !all[key] || typeof all[key] !== 'object') return;
        const day = all[key];
        const next = { ...day };
        let changed = false;
        Object.keys(day).forEach((domain) => {
          if (domain === '_timeline' || !next[domain] || typeof next[domain] !== 'object') return;
          const collapsed = DomainRules.collapseHost(domain, true);
          if (!collapsed || collapsed === domain || !next[domain]) return;
          const source = next[domain];
          delete next[domain];
          next[collapsed] = this.mergeDomainRecord(next[collapsed], source, collapsed);
          changed = true;
        });
        if (Array.isArray(next._timeline)) {
          next._timeline = next._timeline.map((event) => {
            if (!event || !event.domain) return event;
            const collapsed = DomainRules.collapseHost(event.domain, true);
            if (!collapsed || collapsed === event.domain) return event;
            changed = true;
            return { ...event, domain: collapsed };
          });
        }
        if (changed) updates[key] = next;
      });
      if (Object.keys(updates).length) await chrome.storage.local.set(updates);

      const settingsPatch = {};
      const notes = this.collapseDomainMap(this.settings.siteNotes, (left, right) => left || right);
      const tags = this.collapseDomainMap(this.settings.siteTags, (left, right) => {
        const merged = [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])];
        return [...new Set(merged.map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 8);
      });
      const categories = this.collapseDomainMap(this.settings.customCategories);
      const limits = this.collapseDomainMap(this.settings.dailyLimits?.domains, (left, right) => {
        const a = Number(left) || 0;
        const b = Number(right) || 0;
        if (a <= 0) return b;
        if (b <= 0) return a;
        return Math.min(a, b);
      });
      if (notes) settingsPatch.siteNotes = notes;
      if (tags) settingsPatch.siteTags = tags;
      if (categories) settingsPatch.customCategories = categories;
      if (limits) settingsPatch.dailyLimits = { ...(this.settings.dailyLimits || {}), domains: limits };
      if (Object.keys(settingsPatch).length) await this.patchSettings(settingsPatch);

      const dynRes = await chrome.storage.local.get(['timer_dynamic_academic_domains']);
      if (Array.isArray(dynRes.timer_dynamic_academic_domains)) {
        const collapsed = new Set();
        dynRes.timer_dynamic_academic_domains.forEach((domain) => {
          if (typeof domain === 'string' && domain) {
            collapsed.add(DomainRules.collapseHost(domain, true) || domain);
          }
        });
        const nextDynamic = [...collapsed].slice(0, 300);
        this.dynamicAcademicDomains = new Set(nextDynamic);
        await chrome.storage.local.set({ timer_dynamic_academic_domains: nextDynamic });
      }
    });
  }

  collapseDomainMap(map, merge) {
    if (!map || typeof map !== 'object') return null;
    const next = {};
    let changed = false;
    Object.entries(map).forEach(([domain, value]) => {
      const collapsed = DomainRules.collapseHost(String(domain), true) || domain;
      if (collapsed !== domain) changed = true;
      if (next[collapsed] === undefined || collapsed === domain) {
        next[collapsed] = value;
      } else if (merge) {
        next[collapsed] = merge(next[collapsed], value);
        changed = true;
      }
    });
    return changed ? next : null;
  }

  async handleTabChange(tabId) {
    await this.ready;
    this.lastTrackedTabId = tabId;
    if (this.activeTabInfo && this.lastActiveTime) {
      await this.saveTimeSpent(true);
    }

    try {
      const tab = await chrome.tabs.get(tabId);
      if (!tab.url) {
        this.activeTabInfo = null;
        this.suspendTracking();
        return;
      }
      const domain = this.extractDomain(tab.url);
      if (!domain || this.isBlacklisted(domain) || this.settings.isPaused) {
        this.activeTabInfo = null;
        this.suspendTracking();
        return;
      }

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
      this.persistSession();

      if (this.pomodoro && this.pomodoro.isRunning && !this.pomodoro.isPaused && this.settings.pomoBlockDistract) {
        const cat = this.getDomainCategory(domain);
        if (['video', 'social', 'shopping', 'news'].includes(cat)) {
          this.sendFocusBanner(domain);
          this.sendNotification(
            '专注钟进行时提醒',
            `当前正在进行 ${this.pomodoro.durationMins} 分钟专注，建议先回到科研与写作。`
          );
        }
      }
    } catch {
      this.activeTabInfo = null;
      this.suspendTracking();
    }
  }

  async handleWindowBlur() {
    await this.saveTimeSpent(true);
  }

  async handleWindowFocus(windowId) {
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
      this.continuousActiveTime = 0;
      this.saveTimeSpent(true);
    } else if (state === 'active') {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }).then((tabs) => {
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
        chunks.push({ dateKey, hour, durationMs, endMs: chunkEnd });
      }
      curr = chunkEnd;
    }
    return chunks;
  }

  async saveTimeSpent(isFlush = false) {
    if (!this.activeTabInfo || !this.lastActiveTime) return;
    if (this.settings.isPaused && !isFlush) return;

    const activeTab = { ...this.activeTabInfo };
    const domain = activeTab.domain;
    if (!domain || this.isBlacklisted(domain)) return;

    const rawTitle = activeTab.title || domain;
    const tabTitle = String(rawTitle).trim().slice(0, 120);
    const now = Date.now();
    const startTime = this.lastActiveTime;
    let timeSpent = now - startTime;
    let creditedEnd = now;
    const threshold = isFlush ? 1000 : (this.settings.minTimeThreshold || 5000);

    // 电脑休眠或后台被挂起时，只保留唤醒前最多 2 分钟，超出的空档不记入。
    if (timeSpent > MAX_UNSAVED_GAP_MS) {
      creditedEnd = startTime + MAX_UNSAVED_GAP_MS;
      timeSpent = MAX_UNSAVED_GAP_MS;
      this.continuousActiveTime = 0;
    }

    // 先关掉这一段，再异步落盘。失焦后回到浏览器时不会把离开的时间补记进去。
    if (isFlush) {
      this.lastActiveTime = null;
      this.isUserActive = false;
    } else if (timeSpent >= threshold) {
      this.lastActiveTime = now;
      this.lastHeartbeatTime = now;
    }
    this.persistSession();

    if (timeSpent < threshold) {
      if (creditedEnd !== now) await this.checkDailyRollover();
      return;
    }

    this.isSaving = true;

    return this.runInStorageQueue(async () => {
      try {
        this.continuousActiveTime += timeSpent;
        await this.checkBreakReminder();

        const today = this.getTodayKey();
        if (today !== this.currentDay) {
          await this.performDailyRollover(this.currentDay, today);
        }

        const chunks = this.splitDurationByHourAndDay(startTime, creditedEnd);
        let hasTodayChunk = false;

        for (const chunk of chunks) {
          const { dateKey, hour, durationMs, endMs } = chunk;
          const result = await chrome.storage.local.get([dateKey]);
          const dayData = (result && typeof result[dateKey] === 'object' && result[dateKey] !== null)
            ? result[dateKey]
            : {};

          if (!dayData[domain] || typeof dayData[domain] !== 'object') {
            dayData[domain] = {
              timeSpent: 0,
              lastTitle: tabTitle,
              visits: 1,
              lastVisitTime: endMs,
              category: this.getDomainCategory(domain),
              hourlyUsage: new Array(24).fill(0)
            };
          }

          if (!Array.isArray(dayData[domain].hourlyUsage) || dayData[domain].hourlyUsage.length !== 24) {
            const previous = Array.isArray(dayData[domain].hourlyUsage) ? dayData[domain].hourlyUsage : [];
            const hourly = new Array(24).fill(0);
            previous.forEach((value, index) => {
              if (index < 24) hourly[index] = value || 0;
            });
            dayData[domain].hourlyUsage = hourly;
          }
          dayData[domain].category = this.getDomainCategory(domain);

          dayData[domain].timeSpent = (dayData[domain].timeSpent || 0) + durationMs;
          dayData[domain].hourlyUsage[hour] = (dayData[domain].hourlyUsage[hour] || 0) + durationMs;
          dayData[domain].lastTitle = tabTitle;
          dayData[domain].lastVisit = endMs;

          if (!Array.isArray(dayData._timeline)) {
            dayData._timeline = [];
          }

          const category = dayData[domain].category || this.getDomainCategory(domain);
          const chunkDate = new Date(endMs);
          const timeString = chunkDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
          const lastEvent = dayData._timeline[dayData._timeline.length - 1];
          const cleanUrl = activeTab.url ? String(activeTab.url).slice(0, 300) : '';

          if (lastEvent && lastEvent.domain === domain && (endMs - (lastEvent.timestamp || 0) < 120000)) {
            lastEvent.durationMs = (lastEvent.durationMs || 0) + durationMs;
            lastEvent.timestamp = endMs;
            lastEvent.time = timeString;
            lastEvent.date = dateKey;
            if (cleanUrl) lastEvent.url = cleanUrl;
            if (tabTitle) lastEvent.title = tabTitle;
          } else {
            dayData._timeline.push({
              date: dateKey,
              time: timeString,
              timestamp: endMs,
              domain: domain,
              url: cleanUrl,
              title: tabTitle,
              durationMs: durationMs,
              category: category
            });

            if (dayData._timeline.length > TIMELINE_LIMIT) {
              dayData._timeline.shift();
            }
          }

          await chrome.storage.local.set({ [dateKey]: dayData });

          if (dateKey === today) {
            hasTodayChunk = true;
            this.updateBadge(dayData);
            await this.checkLimits(domain, dayData);
          }
        }

        if (!hasTodayChunk) {
          this.updateBadge();
        }
        this.persistSession();
      } catch (error) {
        console.error('保存时间数据失败:', error);
      } finally {
        this.isSaving = false;
      }
    });
  }

  async checkBreakReminder() {
    const reminderMins = this.settings.breakReminderMins || 0;
    if (reminderMins <= 0) return;

    const thresholdMs = reminderMins * 60000;
    const todayKey = this.getTodayKey();
    const notified = { ...(this.settings.notifiedLimits || {}) };
    const breakKey = `${todayKey}_break_${Math.floor(this.continuousActiveTime / thresholdMs)}`;

    if (this.continuousActiveTime >= thresholdMs && !notified[breakKey]) {
      this.sendNotification(
        '连续上网护眼提醒',
        `已连续浏览网页 ${reminderMins} 分钟，建议站起来活动一下，远眺放松眼睛。`
      );
      notified[breakKey] = true;
      this.settings.notifiedLimits = notified;
      await this.patchSettings({ notifiedLimits: notified });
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
          const customCategory = this.settings?.customCategories?.[domain];
          if (customCategory) todayData[domain].category = customCategory;
        }

        await chrome.storage.local.set({ [today]: todayData });
      } catch (error) {
        console.error('记录访问失败:', error);
      }
    });
  }

  async checkLimits(domain, todayData) {
    if (!todayData || typeof todayData !== 'object') return;
    const limits = this.settings.dailyLimits || {};
    const todayKey = this.getTodayKey();
    const notified = { ...(this.settings.notifiedLimits || {}) };
    let changed = false;
    Object.keys(notified).forEach((key) => {
      if (!key.startsWith(todayKey)) {
        delete notified[key];
        changed = true;
      }
    });

    if (limits.global && limits.global > 0) {
      let totalMs = 0;
      Object.entries(todayData).forEach(([k, d]) => {
        if (k !== '_timeline' && d && typeof d === 'object') totalMs += (d.timeSpent || 0);
      });

      const globalNotifiedKey = `${todayKey}_global`;
      if (totalMs >= limits.global && !notified[globalNotifiedKey]) {
        const limitMins = Math.max(1, Math.round(limits.global / 60000));
        this.sendNotification(
          '每日浏览时长达到上限',
          `今日网页浏览总时长已达到 ${limitMins} 分钟限制。`
        );
        notified[globalNotifiedKey] = true;
        changed = true;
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
        changed = true;
      }

      const domainNotifiedKey = `${todayKey}_${domain}`;
      if (domainSpentMs >= domainLimitMs && !notified[domainNotifiedKey]) {
        this.sendNotification(
          `网站限额提醒: ${domain}`,
          `在 ${domain} 的浏览时长已达到 ${Math.round(domainLimitMs / 60000)} 分钟限制。`
        );
        this.sendInPageBanner(domain, Math.round(domainSpentMs / 60000), Math.round(domainLimitMs / 60000), 100);
        notified[domainNotifiedKey] = true;
        changed = true;
      }
    }

    if (changed) {
      this.settings.notifiedLimits = notified;
      await this.patchSettings({ notifiedLimits: notified });
    }
  }

  sendInPageBanner(domain, currentMins, limitMins, percent) {
    if (this.activeTabInfo && this.activeTabInfo.tabId) {
      chrome.tabs.sendMessage(this.activeTabInfo.tabId, {
        type: 'SHOW_LIMIT_BANNER',
        kind: 'limit',
        domain: domain,
        currentMins: currentMins,
        limitMins: limitMins,
        percent: percent
      }).catch(() => {});
    }
  }

  sendFocusBanner(domain) {
    if (this.activeTabInfo && this.activeTabInfo.tabId) {
      chrome.tabs.sendMessage(this.activeTabInfo.tabId, {
        type: 'SHOW_LIMIT_BANNER',
        kind: 'focus',
        domain: domain,
        currentMins: 0,
        limitMins: 0,
        percent: 0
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
        chrome.action.setBadgeText({ text: '停' });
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
        const hours = Math.round(totalMinutes / 60);
        text = `${hours}h`;
      }

      chrome.action.setBadgeText({ text: text.slice(0, 4) });
      const currentCat = this.activeTabInfo?.domain ? this.getDomainCategory(this.activeTabInfo.domain) : 'other';
      const badgeColor = (currentCat === 'academic') ? '#8b5cf6' : '#ff5722';
      chrome.action.setBadgeBackgroundColor({ color: badgeColor });
    } catch {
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
      this.pomodoro = {
        isRunning: false,
        isPaused: false,
        durationMins: 25,
        remainingSecs: 1500,
        endTime: null
      };
    }
  }

  async ensurePomodoro() {
    if (!this.pomodoro) await this.initPomodoro();
  }

  async setPomodoroPreset(mins) {
    await this.ensurePomodoro();
    const safeMins = Math.max(1, parseInt(mins, 10) || 25);
    if (chrome.alarms) {
      chrome.alarms.clear('pomodoro_timer');
    }
    this.pomodoro = {
      isRunning: false,
      isPaused: false,
      durationMins: safeMins,
      remainingSecs: safeMins * 60,
      endTime: null
    };
    await chrome.storage.local.set({ pomodoro_state: this.pomodoro });
  }

  async togglePomodoro() {
    await this.ensurePomodoro();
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
    await this.ensurePomodoro();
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
    if (this.isUserActive && this.activeTabInfo && this.lastActiveTime && !this.settings.isPaused) {
      await this.saveTimeSpent(true);
    }
    await this.checkDailyRollover();
    this.scheduleMidnightAlarm();
  }

  async checkDailyRollover() {
    const today = this.getTodayKey();
    if (today !== this.currentDay) {
      const prevDay = this.currentDay;
      await this.performDailyRollover(prevDay, today);
      this.scheduleMidnightAlarm();
    }
  }

  async performDailyRollover(prevDay, today) {
    if (this.lastRolloverDate === today) return;
    const work = async () => {
      if (this.lastRolloverDate === today) return;
      this.lastRolloverDate = today;
      try {
        this.currentDay = today;
        this.continuousActiveTime = 0;

        if (this.isUserActive) {
          this.lastActiveTime = Date.now();
          this.lastHeartbeatTime = Date.now();
        }

        const stored = await chrome.storage.local.get(['timer_settings']);
        const merged = { ...this.defaultSettings, ...(stored.timer_settings || {}), notifiedLimits: {} };
        this.settings = merged;
        await chrome.storage.local.set({
          timer_settings: merged,
          timer_last_date: today
        });

        await this.resetDailyData();
        await this.updateBadge({});
        this.persistSession();

        chrome.runtime.sendMessage({
          type: 'DATE_ROLLOVER',
          previousDate: prevDay,
          currentDate: today
        }).catch(() => {});
      } catch (err) {
        console.error('执行每日跨日重置流程异常:', err);
      }
    };
    if (this.queueDepth > 0) return work();
    return this.runInStorageQueue(work);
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
      '番茄钟专注完成',
      `已完成 ${mins} 分钟专注，可以休息一下眼睛。`
    );
  }
}

const websiteTimer = new WebsiteTimer();

chrome.runtime.onStartup.addListener(async () => {
  await websiteTimer.ready;
  websiteTimer.setupAlarms();
  await websiteTimer.checkDailyRollover();
  await websiteTimer.resetDailyData();
  websiteTimer.syncCurrentActiveTab();
});

chrome.runtime.onInstalled.addListener(async () => {
  await websiteTimer.ready;
  websiteTimer.setupAlarms();
  await websiteTimer.checkDailyRollover();
  await websiteTimer.resetDailyData();
  websiteTimer.syncCurrentActiveTab();
});
