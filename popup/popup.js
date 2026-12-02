// 网站使用时长统计器 - 弹窗逻辑脚本 (博士科研专属增强版)

class PopupManager {
  constructor() {
    this.currentPeriod = 'today';
    this.currentCategory = 'all';
    this.currentSort = 'time';
    this.currentChart = 'trend';
    this.currentView = 'list'; // 'list' | 'timeline'
    this.searchQuery = '';
    this.selectedTag = 'all';

    this.rawData = {};
    this.settings = {};

    this.pomodoroState = null;
    this.pomoUiInterval = null;

    this.posterTheme = 'cyber';
    this.posterPeriod = 'today';
    this.posterQuoteIndex = 0;
    this.posterQuotes = [
      { text: '“科研是一场马拉松，唯有沉心专注，方能登峰造极。”', author: '博士研读专注勉励' },
      { text: '“凡事在成熟之前，都是极其困难的。”', author: '伊曼努尔·康德' },
      { text: '“把简单的事情做到极致，就是独一无二的创新。”', author: '钱学森' },
      { text: '“科学不仅是理性的冒险，更是一场需要耐心的修行。”', author: '理查德·费曼' },
      { text: '“日拱一卒，功不唐捐；每日推进一点理论与代码。”', author: '治学勉励' },
      { text: '“灵感通常在长久的静寂与极度专注中降临。”', author: '艾伦·图灵' },
      { text: '“板凳要坐十年冷，文章不写一句空。”', author: '范文澜' },
      { text: '“业精于勤，荒于嬉；行成于思，毁于随。”', author: '韩愈' },
      { text: '“Deep work is the superpower of the 21st century.”', author: 'Cal Newport' },
      { text: '“博观而约取，厚积而薄发。”', author: '苏轼' }
    ];

    this.heatmapMode = 'academic';
    this.heatmapSpanWeeks = 26;
    this.selectedHeatmapDate = null;
    this.customInspectDate = null;
    this.pendingMs = 0;
    this.pendingDomain = null;

    this.init();
  }

  async init() {
    this.bindDOM();
    this.setupEventListeners();
    await this.loadSettings();
    await this.loadAllData();
    await this.loadPomodoroState();
    this.startPomodoroUiTimer();
    this.updateCurrentDateDisplay();
    this.startAutoRefresh();
  }

  getTodayKey() {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  getDateKeyOffset(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() - offsetDays);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  formatDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  recentDateKeys(anchorKey, count) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchorKey || '');
    const end = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date();
    const days = [];
    for (let i = count - 1; i >= 0; i--) {
      const date = new Date(end);
      date.setDate(end.getDate() - i);
      days.push(this.formatDateKey(date));
    }
    return days;
  }

  csvCell(value) {
    const text = String(value ?? '');
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  defaultSettings() {
    return {
      blackList: ['newtab', 'extensions', 'devtools', 'localhost', '127.0.0.1'],
      minTimeThreshold: 5000,
      retentionDays: 90,
      isPaused: false,
      breakReminderMins: 45,
      subdomainGrouping: false,
      dailyLimits: { global: 0, domains: {} },
      customCategories: {},
      theme: 'sunset',
      pomoBlockDistract: false,
      siteNotes: {},
      siteTags: {},
      weeklyAcademicGoalHours: 20
    };
  }

  getDomainCategory(domain, data = null) {
    const custom = this.settings?.customCategories?.[domain];
    if (custom) return custom;
    if (typeof DomainRules !== 'undefined') {
      const builtin = DomainRules.classifyBuiltIn(domain);
      if (builtin && builtin !== 'other') return builtin;
    }
    if (data && data.category && data.category !== 'other') return data.category;
    if (typeof DomainRules === 'undefined') return 'other';
    return DomainRules.classifyDomain(domain, {
      dynamicAcademicDomains: this.dynamicAcademicDomains
    });
  }

  dayTotalMs(dKey) {
    const dayObj = this.rawData[dKey];
    if (!dayObj || typeof dayObj !== 'object') return 0;
    let total = 0;
    Object.entries(dayObj).forEach(([key, value]) => {
      if (key !== '_timeline' && value && typeof value === 'object') {
        total += value.timeSpent || 0;
      }
    });
    return total;
  }

  computeStreak() {
    let checkOffset = this.dayTotalMs(this.getTodayKey()) === 0 ? 1 : 0;
    let streakDays = 0;
    for (let i = checkOffset; i < 365; i++) {
      if (this.dayTotalMs(this.getDateKeyOffset(i)) > 0) streakDays += 1;
      else break;
    }
    return streakDays;
  }

  computeFocusScore(domainList, totalMs) {
    if (!totalMs) return { score: null, rating: '暂无数据' };
    let productiveMs = 0;
    domainList.forEach((item) => {
      const parts = item.timeByCategory || {};
      productiveMs += parts.academic || 0;
      productiveMs += parts.work || 0;
    });
    const score = Math.max(0, Math.min(100, Math.round((productiveMs / totalMs) * 100)));
    let rating = '建议休息';
    if (score >= 80) rating = '科研研读';
    else if (score >= 60) rating = '科研平衡';
    else if (score >= 40) rating = '稍有分心';
    return { score, rating };
  }

  sumCategoryMs(aggregatedDomains, category) {
    return Object.values(aggregatedDomains).reduce((sum, item) => {
      return sum + (item.timeByCategory?.[category] || 0);
    }, 0);
  }

  bindDOM() {
    this.elements = {
      navBtns: document.querySelectorAll('.nav-btn'),
      tabContents: document.querySelectorAll('.tab-content'),

      smartInsightsText: document.getElementById('smartInsightsText'),
      heatmapBox: document.getElementById('heatmapBox'),
      heatmapGrid: document.getElementById('heatmapGrid'),
      heatmapModePills: document.querySelectorAll('.heatmap-mode-pill'),
      heatmapSpanSelect: document.getElementById('heatmapSpanSelect'),
      heatActiveDays: document.getElementById('heatActiveDays'),
      heatAcademicTotal: document.getElementById('heatAcademicTotal'),
      heatPeakDay: document.getElementById('heatPeakDay'),
      heatStreak: document.getElementById('heatStreak'),
      heatmapMonthAxis: document.getElementById('heatmapMonthAxis'),
      heatmapScrollArea: document.getElementById('heatmapScrollArea'),
      heatmapCellInspector: document.getElementById('heatmapCellInspector'),
      heatmapLegend: document.getElementById('heatmapLegend'),
      legendMinLabel: document.getElementById('legendMinLabel'),
      legendMaxLabel: document.getElementById('legendMaxLabel'),

      periodBtns: document.querySelectorAll('.period-btn'),
      metricTotalTime: document.getElementById('metricTotalTime'),
      metricWeekTrend: document.getElementById('metricWeekTrend'),
      metricAcademicTime: document.getElementById('metricAcademicTime'),
      metricAcademicCount: document.getElementById('metricAcademicCount'),
      metricTopSite: document.getElementById('metricTopSite'),
      metricTopTime: document.getElementById('metricTopTime'),
      metricFocusScore: document.getElementById('metricFocusScore'),
      metricScoreRating: document.getElementById('metricScoreRating'),

      chartTitle: document.getElementById('chartTitle'),
      chartBtns: document.querySelectorAll('.chart-btn'),
      chartSvg: document.getElementById('chartSvg'),

      // 视图切换
      viewBtns: document.querySelectorAll('.view-btn'),
      listViewSection: document.getElementById('listViewSection'),
      timelineViewSection: document.getElementById('timelineViewSection'),
      timelineList: document.getElementById('timelineList'),

      searchSiteInput: document.getElementById('searchSiteInput'),
      catPills: document.querySelectorAll('.cat-pill'),
      sortSelect: document.getElementById('sortSelect'),
      websitesList: document.getElementById('websitesList'),
      emptyState: document.getElementById('emptyState'),

      pomoPresetBtns: document.querySelectorAll('.pomo-preset-btn'),
      pomoTimerDisplay: document.getElementById('pomoTimerDisplay'),
      pomoStatusText: document.getElementById('pomoStatusText'),
      pomoStartBtn: document.getElementById('pomoStartBtn'),
      pomoFullscreenBtn: document.getElementById('pomoFullscreenBtn'),
      pomoResetBtn: document.getElementById('pomoResetBtn'),
      streakDaysVal: document.getElementById('streakDaysVal'),
      achievementBadges: document.getElementById('achievementBadges'),

      globalLimitInput: document.getElementById('globalLimitInput'),
      saveGlobalLimitBtn: document.getElementById('saveGlobalLimitBtn'),
      domainLimitName: document.getElementById('domainLimitName'),
      domainLimitTime: document.getElementById('domainLimitTime'),
      addDomainLimitBtn: document.getElementById('addDomainLimitBtn'),
      domainLimitsList: document.getElementById('domainLimitsList'),

      pauseTimerToggle: document.getElementById('pauseTimerToggle'),
      breakReminderSelect: document.getElementById('breakReminderSelect'),
      subdomainGroupToggle: document.getElementById('subdomainGroupToggle'),
      customCatName: document.getElementById('customCatName'),
      customCatSelect: document.getElementById('customCatSelect'),
      addCustomCatBtn: document.getElementById('addCustomCatBtn'),
      customCatTags: document.getElementById('customCatTags'),
      blacklistInput: document.getElementById('blacklistInput'),
      addBlacklistBtn: document.getElementById('addBlacklistBtn'),
      blacklistTags: document.getElementById('blacklistTags'),
      themeCards: document.querySelectorAll('.theme-card'),
      retentionSelect: document.getElementById('retentionSelect'),

      exportDataBtn: document.getElementById('exportDataBtn'),
      exportCsvBtn: document.getElementById('exportCsvBtn'),
      exportMdBtn: document.getElementById('exportMdBtn'),
      exportHtmlBtn: document.getElementById('exportHtmlBtn'),
      copySummaryBtn: document.getElementById('copySummaryBtn'),
      openSharePosterBtn: document.getElementById('openSharePosterBtn'),
      exportPosterBtn: document.getElementById('exportPosterBtn'),
      sharePosterModal: document.getElementById('sharePosterModal'),
      closeSharePosterBtn: document.getElementById('closeSharePosterBtn'),
      sharePosterCanvas: document.getElementById('sharePosterCanvas'),
      posterPeriodSelect: document.getElementById('posterPeriodSelect'),
      posterThemeSelect: document.getElementById('posterThemeSelect'),
      posterNextQuoteBtn: document.getElementById('posterNextQuoteBtn'),
      downloadPosterBtn: document.getElementById('downloadPosterBtn'),
      copyPosterImgBtn: document.getElementById('copyPosterImgBtn'),
      importDataBtn: document.getElementById('importDataBtn'),
      purgeShortBtn: document.getElementById('purgeShortBtn'),
      importFileInput: document.getElementById('importFileInput'),
      resetTodayBtn: document.getElementById('resetTodayBtn'),
      clearAllBtn: document.getElementById('clearAllBtn'),

      currentDateDisplay: document.getElementById('currentDateDisplay'),
      lastUpdateTime: document.getElementById('lastUpdateTime'),
      refreshDataBtn: document.getElementById('refreshDataBtn'),
      toastContainer: document.getElementById('toastContainer'),

      trackerStatusBadge: document.getElementById('trackerStatusBadge'),
      detailTimelineList: document.getElementById('detailTimelineList'),

      domainDetailModal: document.getElementById('domainDetailModal'),
      closeDetailModal: document.getElementById('closeDetailModal'),
      detailDomainName: document.getElementById('detailDomainName'),
      openDomainUrlBtn: document.getElementById('openDomainUrlBtn'),
      resetSingleDomainBtn: document.getElementById('resetSingleDomainBtn'),
      detailTotalTime: document.getElementById('detailTotalTime'),
      detailVisits: document.getElementById('detailVisits'),
      detailAvgSession: document.getElementById('detailAvgSession'),
      detailChartSvg: document.getElementById('detailChartSvg'),
      detailNoteInput: document.getElementById('detailNoteInput'),
      detailTagsInput: document.getElementById('detailTagsInput'),
      saveDetailNoteBtn: document.getElementById('saveDetailNoteBtn'),
      detailCategorySelect: document.getElementById('detailCategorySelect'),
      exportSingleDomainCsvBtn: document.getElementById('exportSingleDomainCsvBtn'),
      pomoBlockDistractToggle: document.getElementById('pomoBlockDistractToggle'),

      weeklyGoalProgressText: document.getElementById('weeklyGoalProgressText'),
      weeklyGoalProgressBar: document.getElementById('weeklyGoalProgressBar'),
      weeklyGoalSelect: document.getElementById('weeklyGoalSelect'),
      nextLevelText: document.getElementById('nextLevelText'),
      streakLevelBar: document.getElementById('streakLevelBar'),
      storageUsedText: document.getElementById('storageUsedText'),
      storageSpanText: document.getElementById('storageSpanText'),
      storageUsageBar: document.getElementById('storageUsageBar'),
      modalOverlay: document.getElementById('modalOverlay'),
      modalTitle: document.getElementById('modalTitle'),
      modalMessage: document.getElementById('modalMessage'),
      modalConfirmBtn: document.getElementById('modalConfirmBtn'),
      modalCancelBtn: document.getElementById('modalCancelBtn')
    };
  }

  setupEventListeners() {
    this.elements.navBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTab = btn.dataset.tab;
        this.elements.navBtns.forEach(b => b.classList.remove('active'));
        this.elements.tabContents.forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(targetTab).classList.add('active');
      });
    });

    this.elements.periodBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.elements.periodBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentPeriod = btn.dataset.period;
        this.customInspectDate = null;
        this.selectedHeatmapDate = null;
        this.resetHeatmapInspector();
        const allCells = this.elements.heatmapGrid?.querySelectorAll('.heatmap-cell');
        if (allCells) allCells.forEach(c => c.classList.remove('cell-active'));
        this.renderStatsTab();
      });
    });

    // 浏览活跃热度矩阵模式切换 (科研 / 综合 / 专注度)
    if (this.elements.heatmapModePills) {
      this.elements.heatmapModePills.forEach(pill => {
        pill.addEventListener('click', () => {
          this.elements.heatmapModePills.forEach(p => p.classList.remove('active'));
          pill.classList.add('active');
          const mode = pill.dataset.heatMode || 'academic';
          this.heatmapMode = mode;
          if (this.elements.heatmapBox) {
            this.elements.heatmapBox.dataset.heatMode = mode;
          }
          this.updateHeatmapLegend(mode);
          this.renderHeatmap();
        });
      });
    }

    // 热度矩阵时间跨度选择 (16周 / 26周 / 52周)
    if (this.elements.heatmapSpanSelect) {
      this.elements.heatmapSpanSelect.addEventListener('change', (e) => {
        this.heatmapSpanWeeks = parseInt(e.target.value, 10) || 26;
        this.renderHeatmap();
      });
    }

    // 探针点击下钻委托
    if (this.elements.heatmapCellInspector) {
      this.elements.heatmapCellInspector.addEventListener('click', (e) => {
        const btn = e.target.closest('.heat-drill-btn');
        if (btn && btn.dataset.date) {
          this.inspectSpecificDate(btn.dataset.date);
        }
      });
    }

    // 鼠标移出热力图滚动区时恢复默认探针提示
    if (this.elements.heatmapScrollArea) {
      this.elements.heatmapScrollArea.addEventListener('mouseleave', () => {
        if (!this.selectedHeatmapDate) {
          this.resetHeatmapInspector();
        }
      });
    }

    // 视图切换按钮 (排行榜 vs 时间轴)
    this.elements.viewBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.elements.viewBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentView = btn.dataset.view;

        if (this.currentView === 'list') {
          this.elements.listViewSection.style.display = 'block';
          this.elements.timelineViewSection.style.display = 'none';
        } else {
          this.elements.listViewSection.style.display = 'none';
          this.elements.timelineViewSection.style.display = 'block';
          this.renderTimeline();
        }
      });
    });

    this.elements.chartBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.elements.chartBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentChart = btn.dataset.chart;
        this.renderChartSection();
      });
    });

    this.elements.searchSiteInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.trim().toLowerCase();
      if (this.currentView === 'list') {
        this.renderWebsitesList();
      } else {
        this.renderTimeline();
      }
    });

    this.elements.catPills.forEach(pill => {
      pill.addEventListener('click', () => {
        this.elements.catPills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        this.currentCategory = pill.dataset.cat;
        if (this.currentView === 'list') {
          this.renderWebsitesList();
        } else {
          this.renderTimeline();
        }
      });
    });

    this.elements.sortSelect.addEventListener('change', (e) => {
      this.currentSort = e.target.value;
      this.renderWebsitesList();
    });

    // 博士科研番茄钟预设点击
    this.elements.pomoPresetBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.elements.pomoPresetBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const mins = parseInt(btn.dataset.mins, 10);
        this.setPomodoroPreset(mins);
      });
    });

    this.elements.pomoStartBtn.addEventListener('click', () => this.togglePomodoro());
    this.elements.pomoResetBtn.addEventListener('click', () => this.resetPomodoro());

    this.elements.saveGlobalLimitBtn.addEventListener('click', () => this.saveGlobalLimit());
    this.elements.addDomainLimitBtn.addEventListener('click', () => this.addDomainLimit());

    this.elements.pauseTimerToggle.addEventListener('change', (e) => {
      this.updateSetting('isPaused', e.target.checked);
      this.showToast(e.target.checked ? '已暂停网页计时' : '已恢复网页计时', 'success');
    });

    this.elements.breakReminderSelect.addEventListener('change', (e) => {
      const val = parseInt(e.target.value, 10);
      this.updateSetting('breakReminderMins', val);
      this.showToast(val > 0 ? `久坐提醒已设为连续 ${val} 分钟` : '连续提醒已关闭', 'success');
    });

    this.elements.subdomainGroupToggle.addEventListener('change', (e) => {
      this.updateSetting('subdomainGrouping', e.target.checked);
      this.showToast(e.target.checked ? '已开启子域名合并，相同主域名的历史记录会归并' : '已关闭子域名合并，之后按完整域名分别统计', 'success');
    });

    this.elements.addCustomCatBtn.addEventListener('click', () => this.addCustomCategory());
    this.elements.addBlacklistBtn.addEventListener('click', () => this.addBlacklistDomain());

    this.elements.themeCards.forEach(card => {
      card.addEventListener('click', () => {
        const themeVal = card.dataset.themeVal;
        this.applyTheme(themeVal);
        this.updateSetting('theme', themeVal);
      });
    });

    this.elements.retentionSelect.addEventListener('change', (e) => {
      const val = parseInt(e.target.value, 10);
      this.updateSetting('retentionDays', val);
      this.showToast(`数据保留规则已更新为: ${val === 0 ? '永久' : val + '天'}`, 'success');
    });

    this.elements.exportDataBtn.addEventListener('click', () => this.exportJSONData());
    this.elements.exportCsvBtn.addEventListener('click', () => this.exportCSVData());
    if (this.elements.exportMdBtn) {
      this.elements.exportMdBtn.addEventListener('click', () => this.exportMarkdownReport());
    }
    if (this.elements.exportHtmlBtn) {
      this.elements.exportHtmlBtn.addEventListener('click', () => this.exportHTMLReport());
    }
    if (this.elements.copySummaryBtn) {
      this.elements.copySummaryBtn.addEventListener('click', () => this.copyDailyResearchSummary());
    }
    if (this.elements.openSharePosterBtn) {
      this.elements.openSharePosterBtn.addEventListener('click', () => this.openSharePosterModal());
    }
    if (this.elements.exportPosterBtn) {
      this.elements.exportPosterBtn.addEventListener('click', () => this.openSharePosterModal());
    }
    if (this.elements.closeSharePosterBtn) {
      this.elements.closeSharePosterBtn.addEventListener('click', () => {
        if (this.elements.sharePosterModal) this.elements.sharePosterModal.style.display = 'none';
      });
    }
    if (this.elements.downloadPosterBtn) {
      this.elements.downloadPosterBtn.addEventListener('click', () => this.downloadPosterImage());
    }
    if (this.elements.copyPosterImgBtn) {
      this.elements.copyPosterImgBtn.addEventListener('click', () => this.copyPosterToClipboard());
    }
    if (this.elements.posterPeriodSelect) {
      this.elements.posterPeriodSelect.addEventListener('change', (e) => {
        this.posterPeriod = e.target.value;
        this.renderSharePosterToCanvas(this.elements.sharePosterCanvas);
      });
    }
    if (this.elements.posterThemeSelect) {
      this.elements.posterThemeSelect.addEventListener('change', (e) => {
        this.posterTheme = e.target.value;
        this.renderSharePosterToCanvas(this.elements.sharePosterCanvas);
        this.showToast('已切换战报主题 🎨', 'success');
      });
    }
    if (this.elements.posterNextQuoteBtn) {
      this.elements.posterNextQuoteBtn.addEventListener('click', () => {
        this.posterQuoteIndex = (this.posterQuoteIndex + 1) % this.posterQuotes.length;
        this.renderSharePosterToCanvas(this.elements.sharePosterCanvas);
        this.showToast('已更换激励金句 ✨', 'success');
      });
    }
    if (this.elements.sharePosterModal) {
      this.elements.sharePosterModal.addEventListener('click', (e) => {
        if (e.target === this.elements.sharePosterModal) {
          this.elements.sharePosterModal.style.display = 'none';
        }
      });
    }
    if (this.elements.saveDetailNoteBtn) {
      this.elements.saveDetailNoteBtn.addEventListener('click', () => this.saveSiteNote());
    }
    this.updateTrackerStatusBadge();
    setInterval(() => this.updateTrackerStatusBadge(), 5000);
    if (this.elements.pomoBlockDistractToggle) {
      this.elements.pomoBlockDistractToggle.addEventListener('change', (e) => {
        this.updateSetting('pomoBlockDistract', e.target.checked);
        this.showToast(e.target.checked ? '已开启专注防打扰提醒' : '已关闭专注防打扰提醒', 'success');
      });
    }
    if (this.elements.weeklyGoalSelect) {
      this.elements.weeklyGoalSelect.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10);
        this.updateSetting('weeklyAcademicGoalHours', val);
        this.renderStatsTab();
        this.showToast(`本周科研与工作目标调整为 ${val} 小时`, 'success');
      });
    }
    if (this.elements.pomoFullscreenBtn) {
      this.elements.pomoFullscreenBtn.addEventListener('click', () => {
        chrome.windows.create({
          url: chrome.runtime.getURL('focus.html'),
          type: 'normal',
          state: 'fullscreen'
        });
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.elements.sharePosterModal && this.elements.sharePosterModal.style.display !== 'none') {
        this.elements.sharePosterModal.style.display = 'none';
      } else if (this.elements.domainDetailModal && this.elements.domainDetailModal.style.display !== 'none') {
        this.elements.domainDetailModal.style.display = 'none';
      } else if (this.elements.modalOverlay && this.elements.modalOverlay.style.display !== 'none') {
        this.elements.modalOverlay.style.display = 'none';
      }
    });
    this.elements.importDataBtn.addEventListener('click', () => this.elements.importFileInput.click());
    this.elements.purgeShortBtn.addEventListener('click', () => this.purgeShortVisits());
    this.elements.importFileInput.addEventListener('change', (e) => this.importJSONData(e));

    this.elements.resetTodayBtn.addEventListener('click', () => {
      this.showConfirmModal('重置今日数据', '确定要清空今日的所有浏览记录吗？此操作不可撤销。', () => this.resetTodayData());
    });

    this.elements.clearAllBtn.addEventListener('click', () => {
      this.showConfirmModal('清空所有历史', '警告：此操作将清空包含历史记录与限制设置在内的所有数据！确定继续？', () => this.clearAllHistoryData());
    });

    this.elements.closeDetailModal.addEventListener('click', () => {
      this.elements.domainDetailModal.style.display = 'none';
    });
    if (this.elements.openDomainUrlBtn) {
      this.elements.openDomainUrlBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const domain = this.currentInspectingDomain;
        if (domain) {
          const url = domain.startsWith('http') ? domain : 'https://' + domain;
          chrome.tabs.create({ url: url });
        }
      });
    }
    if (this.elements.detailDomainName) {
      this.elements.detailDomainName.addEventListener('click', () => {
        const domain = this.currentInspectingDomain;
        if (domain) {
          const url = domain.startsWith('http') ? domain : 'https://' + domain;
          chrome.tabs.create({ url: url });
        }
      });
    }
    if (this.elements.resetSingleDomainBtn) {
      this.elements.resetSingleDomainBtn.addEventListener('click', () => {
        const domain = this.currentInspectingDomain;
        if (domain) {
          this.showConfirmModal(
            `重置 ${domain} 历史数据`,
            `确定要彻底清空 ${domain} 的所有统计数据与浏览记录吗？此操作不可撤销。`,
            () => this.resetSingleDomainData(domain)
          );
        }
      });
    }
    if (this.elements.exportSingleDomainCsvBtn) {
      this.elements.exportSingleDomainCsvBtn.addEventListener('click', () => {
        this.exportSingleDomainCSV();
      });
    }
    this.elements.domainDetailModal.addEventListener('click', (e) => {
      if (e.target === this.elements.domainDetailModal) {
        this.elements.domainDetailModal.style.display = 'none';
      }
    });

    // 📜 点击 24小时时间轴日志 记录，在新标签页跳转到对应的网页
    if (this.elements.timelineList) {
      this.elements.timelineList.addEventListener('click', (e) => {
        const linkEl = e.target.closest('.timeline-item-clickable');
        if (linkEl) {
          const url = linkEl.getAttribute('href');
          if (url && url !== '#') {
            e.preventDefault();
            if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
              chrome.tabs.create({ url: url });
            } else {
              window.open(url, '_blank');
            }
          }
        }
      });
    }

    if (this.elements.detailTimelineList) {
      this.elements.detailTimelineList.addEventListener('click', (e) => {
        const linkEl = e.target.closest('.detail-timeline-item-clickable');
        if (linkEl) {
          const url = linkEl.getAttribute('href');
          if (url && url !== '#') {
            e.preventDefault();
            if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
              chrome.tabs.create({ url: url });
            } else {
              window.open(url, '_blank');
            }
          }
        }
      });
    }

    this.elements.refreshDataBtn.addEventListener('click', () => {
      this.loadAllData();
      this.showToast('数据已更新', 'success');
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.pomodoro_state && changes.pomodoro_state.newValue) {
          this.syncPomodoroUI(changes.pomodoro_state.newValue);
        }
        if (changes.timer_settings && changes.timer_settings.newValue) {
          this.settings = { ...this.defaultSettings(), ...changes.timer_settings.newValue };
        }
        if (changes.timer_dynamic_academic_domains) {
          const next = changes.timer_dynamic_academic_domains.newValue;
          this.dynamicAcademicDomains = new Set(Array.isArray(next) ? next : []);
        }
        const hasDataChanges = Object.keys(changes).some(k => /^\d{4}-\d{2}-\d{2}$/.test(k) || k === 'timer_settings' || k === 'timer_last_date' || k === 'timer_dynamic_academic_domains');
        if (hasDataChanges) {
          if (this._reloadDebounce) clearTimeout(this._reloadDebounce);
          this._reloadDebounce = setTimeout(() => {
            this.loadAllData();
          }, 250);
        }
      }
    });

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message) => {
        if (message && message.type === 'DATE_ROLLOVER') {
          console.log('[Popup] 收到每日凌晨自动重置广播:', message);
          this.updateCurrentDateDisplay();
          this.loadAllData();
          this.showToast('📅 已跨过零点，每日统计已自动重置', 'info');
        }
      });
    }

  }

  async loadSettings() {
    try {
      const res = await chrome.storage.local.get(['timer_settings']);
      this.settings = { ...this.defaultSettings(), ...(res.timer_settings || {}) };
      const dynRes = await chrome.storage.local.get(['timer_dynamic_academic_domains']);
      if (Array.isArray(dynRes.timer_dynamic_academic_domains)) {
        this.dynamicAcademicDomains = new Set(dynRes.timer_dynamic_academic_domains);
      } else {
        this.dynamicAcademicDomains = new Set();
      }
      this.applySettingsToUI();
    } catch (e) {
      console.error('加载设置失败:', e);
    }
  }

  applySettingsToUI() {
    this.elements.pauseTimerToggle.checked = !!this.settings.isPaused;
    this.elements.subdomainGroupToggle.checked = !!this.settings.subdomainGrouping;
    if (this.elements.pomoBlockDistractToggle) {
      this.elements.pomoBlockDistractToggle.checked = !!this.settings.pomoBlockDistract;
    }
    if (this.elements.weeklyGoalSelect && this.settings.weeklyAcademicGoalHours) {
      this.elements.weeklyGoalSelect.value = this.settings.weeklyAcademicGoalHours.toString();
    }

    if (this.settings.breakReminderMins !== undefined) {
      this.elements.breakReminderSelect.value = this.settings.breakReminderMins.toString();
    }

    const globalMins = this.settings.dailyLimits?.global ? Math.round(this.settings.dailyLimits.global / 60000) : 0;
    this.elements.globalLimitInput.value = globalMins || '';

    const theme = this.settings.theme || 'sunset';
    this.applyTheme(theme);

    if (this.settings.retentionDays !== undefined) {
      this.elements.retentionSelect.value = this.settings.retentionDays.toString();
    }

    this.renderCustomCategoryTags();
    this.renderBlacklistTags();
    this.renderDomainLimitsList();
  }

  applyTheme(themeName) {
    document.body.setAttribute('data-theme', themeName);
    this.elements.themeCards.forEach(c => {
      c.classList.toggle('active', c.dataset.themeVal === themeName);
    });
  }

  async updateSetting(key, val) {
    await this.updateSettings({ [key]: val });
  }

  async updateSettings(partial) {
    const res = await chrome.storage.local.get(['timer_settings']);
    const latest = { ...this.defaultSettings(), ...(res.timer_settings || {}), ...partial };
    this.settings = latest;
    await chrome.storage.local.set({ timer_settings: latest });
  }

  async loadAllData() {
    try {
      const res = await chrome.storage.local.get(null);
      const raw = {};
      Object.keys(res).forEach(k => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          raw[k] = res[k];
        }
      });
      this.rawData = raw;
      this.renderStatsTab();
      this.renderHeatmap();
      this.renderStreakAndAchievements();
      this.renderStorageHealth();
      this.updateLastUpdateTime();

      if (this.currentInspectingDomain && this.elements.domainDetailModal && this.elements.domainDetailModal.style.display === 'flex') {
        this.renderDetailTimeline(this.currentInspectingDomain);
      }
    } catch (e) {
      console.error('加载数据失败:', e);
    }
  }

  renderStorageHealth() {
    if (!chrome.storage.local.getBytesInUse) return;
    chrome.storage.local.getBytesInUse(null, (bytes) => {
      const kb = (bytes / 1024).toFixed(1);
      const mb = (bytes / (1024 * 1024)).toFixed(2);
      const spanDays = Object.keys(this.rawData).length;

      if (this.elements.storageUsedText) {
        this.elements.storageUsedText.textContent = bytes > 1048576 ? `${mb} MB` : `${kb} KB`;
      }
      if (this.elements.storageSpanText) {
        this.elements.storageSpanText.textContent = `${spanDays} 天`;
      }
      if (this.elements.storageUsageBar) {
        const scale = 100 * 1024 * 1024;
        const pct = Math.min(100, Math.round((bytes / scale) * 100));
        this.elements.storageUsageBar.style.width = `${bytes > 0 ? Math.max(1, pct) : 0}%`;
        this.elements.storageUsageBar.title = '按 100MB 视觉刻度显示。扩展使用不限额的本地存储，这不是硬上限。';
      }
    });
  }

  renderStatsTab() {
    this.updateCurrentDateDisplay();
    const { dates, aggregatedDomains, periodData } = this.applyPendingOverlay(this.getProcessedPeriodData());
    this.renderWeeklyGoalProgress();
    this.renderMetrics(dates, aggregatedDomains);
    this.renderSmartInsights(aggregatedDomains);
    this.renderChartSection(periodData, aggregatedDomains);

    if (this.currentView === 'list') {
      this.renderWebsitesList(aggregatedDomains);
    } else {
      this.renderTimeline();
    }
  }

  renderWeeklyGoalProgress() {
    if (!this.elements.weeklyGoalProgressText || !this.elements.weeklyGoalProgressBar) return;

    const mondayOffset = (new Date().getDay() + 6) % 7;
    let goalMs = 0;
    for (let i = mondayOffset; i >= 0; i--) {
      const dayObj = this.rawData[this.getDateKeyOffset(i)];
      if (!dayObj || typeof dayObj !== 'object') continue;
      Object.entries(dayObj).forEach(([domain, data]) => {
        if (domain === '_timeline' || !data || typeof data !== 'object') return;
        const cat = this.getDomainCategory(domain, data);
        if (cat === 'academic' || cat === 'work') goalMs += (data.timeSpent || 0);
      });
    }
    if (this.pendingMs > 0 && this.pendingDomain) {
      const pendingCat = this.getDomainCategory(this.pendingDomain);
      if (pendingCat === 'academic' || pendingCat === 'work') goalMs += this.pendingMs;
    }

    const goalHours = (goalMs / 3600000).toFixed(1);
    const targetHours = this.settings.weeklyAcademicGoalHours || 20;
    const pct = targetHours > 0 ? Math.min(100, Math.round((Number(goalHours) / targetHours) * 100)) : 0;

    this.elements.weeklyGoalProgressText.textContent = `${goalHours} / ${targetHours} 小时 (${pct}%)`;
    this.elements.weeklyGoalProgressBar.style.width = `${pct}%`;
  }

  getProcessedPeriodData(customPeriod = null) {
    const period = customPeriod || this.currentPeriod;
    const allDates = Object.keys(this.rawData).sort();
    const todayKey = this.getTodayKey();
    let dates = [];

    if (period === 'custom' && this.customInspectDate) {
      dates = [this.customInspectDate];
    } else if (period && /^\d{4}-\d{2}-\d{2}$/.test(period)) {
      dates = [period];
    } else if (period === 'today') {
      dates = [todayKey];
    } else if (period === 'yesterday') {
      dates = [this.getDateKeyOffset(1)];
    } else if (period === 'week') {
      for (let i = 6; i >= 0; i--) dates.push(this.getDateKeyOffset(i));
    } else if (period === 'month') {
      for (let i = 29; i >= 0; i--) dates.push(this.getDateKeyOffset(i));
    } else if (period === 'all') {
      dates = allDates.length > 0 ? allDates : [todayKey];
    } else {
      dates = [todayKey];
    }

    const aggregatedDomains = {};
    const periodData = {};

    dates.forEach(dKey => {
      const dayObj = this.rawData[dKey] || {};
      let dayTotal = 0;

      Object.entries(dayObj).forEach(([domain, data]) => {
        if (domain === '_timeline') return;

        const timeSpent = data.timeSpent || 0;
        const visits = data.visits || 0;
        const category = this.getDomainCategory(domain, data);

        dayTotal += timeSpent;

        if (!aggregatedDomains[domain]) {
          aggregatedDomains[domain] = {
            domain: domain,
            timeSpent: 0,
            visits: 0,
            lastTitle: data.lastTitle || domain,
            category: category,
            timeByCategory: {},
            hourlyUsage: new Array(24).fill(0),
            hourlyByCategory: {}
          };
        }

        const bucket = aggregatedDomains[domain];
        bucket.timeSpent += timeSpent;
        bucket.visits += visits;
        if (data.lastTitle) bucket.lastTitle = data.lastTitle;
        bucket.timeByCategory[category] = (bucket.timeByCategory[category] || 0) + timeSpent;

        if (!bucket.hourlyByCategory[category]) {
          bucket.hourlyByCategory[category] = new Array(24).fill(0);
        }
        let hourlySum = 0;
        if (data.hourlyUsage) {
          for (let h = 0; h < 24; h++) {
            const part = data.hourlyUsage[h] || 0;
            bucket.hourlyUsage[h] += part;
            bucket.hourlyByCategory[category][h] += part;
            hourlySum += part;
          }
        }
        if (timeSpent > hourlySum) {
          const stamp = data.lastVisit || data.lastVisitTime;
          const parsedHour = stamp ? new Date(stamp).getHours() : 12;
          const hour = parsedHour >= 0 && parsedHour < 24 ? parsedHour : 12;
          const gap = timeSpent - hourlySum;
          bucket.hourlyUsage[hour] += gap;
          bucket.hourlyByCategory[category][hour] += gap;
        }
      });

      periodData[dKey] = {
        totalTime: dayTotal,
        dayData: dayObj
      };
    });

    Object.values(aggregatedDomains).forEach((item) => {
      const custom = this.settings?.customCategories?.[item.domain];
      if (custom) {
        item.category = custom;
        item.timeByCategory = { [custom]: item.timeSpent };
        item.hourlyByCategory = { [custom]: item.hourlyUsage.slice() };
        return;
      }
      let best = item.category || 'other';
      let bestMs = -1;
      Object.entries(item.timeByCategory || {}).forEach(([cat, ms]) => {
        if (ms > bestMs) {
          best = cat;
          bestMs = ms;
        }
      });
      item.category = best;
    });

    let totalMs = 0;
    Object.values(aggregatedDomains).forEach(d => {
      totalMs += (d.timeSpent || 0);
    });

    return { dates, aggregatedDomains, periodData, totalMs };
  }

  applyPendingOverlay(processed) {
    const pending = Number(this.pendingMs) || 0;
    const domain = this.pendingDomain;
    const today = this.getTodayKey();
    if (pending <= 0 || !domain || !processed?.dates?.includes(today)) return processed;

    const hour = new Date().getHours();
    if (processed.periodData?.[today]) {
      processed.periodData[today].totalTime += pending;
    }

    let bucket = processed.aggregatedDomains[domain];
    const category = bucket?.category || this.getDomainCategory(domain);
    if (!bucket) {
      bucket = {
        domain,
        timeSpent: 0,
        visits: 0,
        lastTitle: domain,
        category,
        timeByCategory: {},
        hourlyUsage: new Array(24).fill(0),
        hourlyByCategory: {}
      };
      processed.aggregatedDomains[domain] = bucket;
    }
    bucket.timeSpent += pending;
    bucket.timeByCategory[category] = (bucket.timeByCategory[category] || 0) + pending;
    bucket.hourlyUsage[hour] = (bucket.hourlyUsage[hour] || 0) + pending;
    if (!bucket.hourlyByCategory[category]) {
      bucket.hourlyByCategory[category] = new Array(24).fill(0);
    }
    bucket.hourlyByCategory[category][hour] += pending;
    processed.totalMs = (processed.totalMs || 0) + pending;
    return processed;
  }

  formatTimestampDate(ts) {
    if (!ts) return this.getTodayKey();
    const d = new Date(ts);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // 📜 渲染 Chronological 浏览时间轴日志 (按日期分组精细区分)
  renderTimeline() {
    const { dates } = this.getProcessedPeriodData();
    let events = [];
    const todayKey = this.getTodayKey();
    const yesterdayKey = this.getDateKeyOffset(1);

    dates.forEach(dKey => {
      const dayObj = this.rawData[dKey] || {};
      const timelineArr = dayObj._timeline || [];
      timelineArr.forEach(item => {
        if (!item || !item.domain) return;
        events.push({
          ...item,
          dateKey: dKey,
          category: this.getDomainCategory(item.domain, { category: item.category })
        });
      });
    });

    if (this.currentCategory !== 'all') {
      events = events.filter(e => e.category === this.currentCategory);
    }

    if (this.searchQuery) {
      events = events.filter(e =>
        String(e.domain || '').toLowerCase().includes(this.searchQuery) ||
        (e.title && e.title.toLowerCase().includes(this.searchQuery))
      );
    }

    events.sort((a, b) => b.timestamp - a.timestamp);

    const container = this.elements.timelineList;
    const emptyState = this.elements.emptyState;

    if (events.length === 0) {
      container.innerHTML = '';
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';

    let html = '';
    let lastDateGroup = null;

    events.forEach(ev => {
      const dKey = ev.dateKey || (ev.timestamp ? this.formatTimestampDate(ev.timestamp) : todayKey);
      if (dKey !== lastDateGroup) {
        lastDateGroup = dKey;
        let dateTagLabel = dKey;
        if (dKey === todayKey) dateTagLabel = `📅 今日 (${dKey})`;
        else if (dKey === yesterdayKey) dateTagLabel = `📅 昨日 (${dKey})`;
        else dateTagLabel = `📅 ${dKey}`;

        html += `
          <div class="timeline-date-group-header" style="font-size:12px; font-weight:700; color:var(--primary); margin: 10px 0 6px 0; padding-bottom:4px; border-bottom: 1px dashed rgba(255,255,255,0.15);">
            ${dateTagLabel}
          </div>
        `;
      }

      const durStr = this.formatDuration(ev.durationMs);
      const safeDomain = this.escapeHtml(ev.domain);
      const safeTitle = this.escapeHtml(ev.title || ev.domain);
      const timeStr = this.escapeHtml(ev.time || '12:00');

      let rawUrl = ev.url || ev.domain;
      if (rawUrl && !rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
        rawUrl = 'https://' + rawUrl;
      }
      const safeUrl = this.escapeHtml(rawUrl);

      html += `
        <a class="timeline-item timeline-item-clickable" href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="点击跳转至网页：${safeUrl}">
          <div class="timeline-dot"></div>
          <div class="timeline-time">${timeStr}</div>
          <div class="timeline-content">
            <div class="timeline-header-row">
              <span class="timeline-domain">${safeDomain} <span class="timeline-link-icon">↗</span></span>
              <span class="timeline-dur">+${durStr}</span>
            </div>
            <div class="timeline-page-title truncate">${safeTitle}</div>
          </div>
        </a>
      `;
    });

    container.innerHTML = html;
  }

  renderSmartInsights(aggregatedDomains) {
    const list = Object.values(aggregatedDomains);
    let totalMs = 0;
    const catMs = { academic: 0, work: 0, video: 0, social: 0, shopping: 0, news: 0, other: 0 };

    list.forEach(d => {
      totalMs += d.timeSpent;
      Object.entries(d.timeByCategory || {}).forEach(([c, ms]) => {
        if (catMs[c] !== undefined) catMs[c] += ms;
      });
    });

    if (totalMs === 0) {
      this.elements.smartInsightsText.textContent = '💡 提示：开始浏览论文或科研网站后，此处将呈现博士研读状态分析。';
      return;
    }

    const acadMins = Math.round(catMs.academic / 60000);
    const workMins = Math.round(catMs.work / 60000);
    const entMins = Math.round((catMs.video + catMs.social + catMs.shopping) / 60000);

    if (acadMins > 60) {
      this.elements.smartInsightsText.textContent = `🎓 棒极了！您已累计研读学术科研 ${acadMins} 分钟，科研学术专注度极高，加油论文推进！`;
    } else if ((acadMins + workMins) > entMins) {
      this.elements.smartInsightsText.textContent = `🌟 生产力良好！科研与工作总耗时 ${acadMins + workMins} 分钟，科研工作占比持续领先。`;
    } else if (entMins > 120) {
      this.elements.smartInsightsText.textContent = `💡 提醒：您在娱乐社交网站已浏览 ${entMins} 分钟，建议开启论文研读番茄钟回归科研沉浸。`;
    } else {
      this.elements.smartInsightsText.textContent = `📊 提示：当前科研与上网节奏平稳，合理分配文献阅读与思考时间。`;
    }
  }

  renderHeatmap() {
    if (!this.elements.heatmapGrid) return;
    const grid = this.elements.heatmapGrid;
    const scrollArea = this.elements.heatmapScrollArea;
    if (this._heatmapSpan !== this.heatmapSpanWeeks) {
      this._heatmapPainted = false;
      this._heatmapSpan = this.heatmapSpanWeeks;
    }
    const previousScroll = scrollArea ? scrollArea.scrollLeft : 0;
    const stickToEnd = !scrollArea || !this._heatmapPainted || (scrollArea.scrollWidth - scrollArea.clientWidth - scrollArea.scrollLeft < 28);
    grid.innerHTML = '';

    if (this.elements.heatmapMonthAxis) {
      this.elements.heatmapMonthAxis.innerHTML = '';
    }

    const mode = this.heatmapMode || 'academic';
    const numWeeks = this.heatmapSpanWeeks || 26;
    const today = new Date();
    // Monday is 0, Tuesday is 1, ..., Sunday is 6
    const todayIso = (today.getDay() + 6) % 7;

    // Start date is Monday of the week that was (numWeeks - 1) weeks ago
    const daysSinceStartMonday = (numWeeks - 1) * 7 + todayIso;
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - daysSinceStartMonday);
    startDate.setHours(0, 0, 0, 0);

    const todayKey = this.getTodayKey();
    const monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
    const weekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

    let activeDaysCount = 0;
    let totalAcademicMs = 0;
    let peakDayMs = 0;
    let lastMonth = -1;
    let lastLabelWeek = -3;

    const colStep = 12.5;
    const totalWidthPx = Math.ceil(numWeeks * colStep);
    grid.style.width = `${totalWidthPx}px`;
    if (this.elements.heatmapMonthAxis) {
      this.elements.heatmapMonthAxis.style.width = `${totalWidthPx}px`;
    }

    const cellsData = [];

    for (let w = 0; w < numWeeks; w++) {
      let weekTransitionMonth = -1;

      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(startDate);
        cellDate.setDate(startDate.getDate() + (w * 7 + d));

        const y = cellDate.getFullYear();
        const m = String(cellDate.getMonth() + 1).padStart(2, '0');
        const dayNum = String(cellDate.getDate()).padStart(2, '0');
        const dKey = `${y}-${m}-${dayNum}`;

        const isFuture = (w === numWeeks - 1 && d > todayIso) || cellDate > today;
        const isToday = dKey === todayKey;

        const curMonth = cellDate.getMonth();
        if ((d === 0 || cellDate.getDate() === 1) && curMonth !== lastMonth && (w - lastLabelWeek) >= 3) {
          weekTransitionMonth = curMonth;
          lastMonth = curMonth;
          lastLabelWeek = w;
        }

        if (isFuture) {
          cellsData.push({
            dKey,
            cellDate,
            isFuture: true,
            isToday: false,
            weekdayName: weekdayNames[d],
            totalMs: 0,
            academicMs: 0,
            focusScore: 0,
            level: 0
          });
          continue;
        }

        const dayObj = this.rawData[dKey] || {};
        let dayTotalMs = 0;
        let dayAcademicMs = 0;
        let dayProductiveMs = 0;

        Object.entries(dayObj).forEach(([domain, data]) => {
          if (domain === '_timeline' || !data || typeof data !== 'object') return;
          const spent = data.timeSpent || 0;
          dayTotalMs += spent;

          const cat = this.getDomainCategory(domain, data);
          if (cat === 'academic') {
            dayAcademicMs += spent;
            dayProductiveMs += spent;
          } else if (cat === 'work') {
            dayProductiveMs += spent;
          }
        });

        if (dayTotalMs > 0) activeDaysCount++;
        totalAcademicMs += dayAcademicMs;

        const compareMs = (mode === 'academic') ? dayAcademicMs : dayTotalMs;
        if (compareMs > peakDayMs) peakDayMs = compareMs;

        let score = 0;
        if (dayTotalMs > 0) {
          score = Math.min(100, Math.max(0, Math.round((dayProductiveMs / dayTotalMs) * 100)));
        }

        let level = 0;
        if (mode === 'academic') {
          const acadMins = Math.round(dayAcademicMs / 60000);
          if (acadMins > 0) {
            if (acadMins < 30) level = 1;
            else if (acadMins < 120) level = 2;
            else if (acadMins < 240) level = 3;
            else level = 4;
          }
        } else if (mode === 'total') {
          const totMins = Math.round(dayTotalMs / 60000);
          if (totMins > 0) {
            if (totMins < 60) level = 1;
            else if (totMins < 180) level = 2;
            else if (totMins < 360) level = 3;
            else level = 4;
          }
        } else if (mode === 'score') {
          if (dayTotalMs > 0) {
            if (score < 50) level = 1;
            else if (score < 70) level = 2;
            else if (score < 85) level = 3;
            else level = 4;
          }
        }

        cellsData.push({
          dKey,
          cellDate,
          isFuture: false,
          isToday,
          weekdayName: weekdayNames[d],
          totalMs: dayTotalMs,
          academicMs: dayAcademicMs,
          focusScore: score,
          level
        });
      }

      if (weekTransitionMonth !== -1 && this.elements.heatmapMonthAxis) {
        const monthLabel = document.createElement('span');
        monthLabel.className = 'heatmap-month-label';
        monthLabel.style.left = `${Math.round(w * colStep)}px`;
        monthLabel.textContent = monthNames[weekTransitionMonth];
        this.elements.heatmapMonthAxis.appendChild(monthLabel);
      }
    }

    // 统计条指标更新
    if (this.elements.heatActiveDays) {
      this.elements.heatActiveDays.textContent = `${activeDaysCount}天`;
    }
    if (this.elements.heatAcademicTotal) {
      this.elements.heatAcademicTotal.textContent = `${(totalAcademicMs / 3600000).toFixed(1)}h`;
    }
    if (this.elements.heatPeakDay) {
      this.elements.heatPeakDay.textContent = `${(peakDayMs / 3600000).toFixed(1)}h`;
    }

    if (this.elements.heatStreak) {
      this.elements.heatStreak.textContent = `${this.computeStreak()}天`;
    }

    // 渲染单元格
    cellsData.forEach(info => {
      const cell = document.createElement('div');
      cell.className = 'heatmap-cell';
      cell.dataset.date = info.dKey;

      if (info.isFuture) {
        cell.classList.add('cell-future');
        cell.title = `${info.dKey} (未到达)`;
      } else {
        cell.classList.add(`sq-${info.level}`);
        if (info.isToday) cell.classList.add('cell-today');
        if (this.selectedHeatmapDate === info.dKey) cell.classList.add('cell-active');

        // 统一悬浮探针与点击交互
        cell.addEventListener('mouseenter', () => {
          this.showHeatmapInspector(info);
        });

        cell.addEventListener('click', () => {
          this.selectHeatmapCell(info.dKey, cell, info);
        });
      }

      grid.appendChild(cell);
    });

    this.updateHeatmapLegend(mode);

    if (scrollArea) {
      requestAnimationFrame(() => {
        scrollArea.scrollLeft = stickToEnd ? scrollArea.scrollWidth : previousScroll;
        this._heatmapPainted = true;
      });
    }
  }

  showHeatmapInspector(info) {
    if (!this.elements.heatmapCellInspector) return;

    const mode = this.heatmapMode || 'academic';
    let detailStr = '';

    if (info.totalMs === 0) {
      detailStr = `<span style="color:var(--text-muted)">0分钟 (无浏览)</span>`;
    } else if (mode === 'academic') {
      detailStr = `科研 <b>${this.formatDuration(info.academicMs)}</b> / 全天 ${this.formatDuration(info.totalMs)} <span style="opacity:0.75;font-size:9.5px;">(${info.focusScore}分)</span>`;
    } else if (mode === 'total') {
      detailStr = `全天 <b>${this.formatDuration(info.totalMs)}</b> <span style="opacity:0.75;font-size:9.5px;">(科研 ${this.formatDuration(info.academicMs)})</span>`;
    } else {
      detailStr = `专注 <b>${info.focusScore}分</b> <span style="opacity:0.75;font-size:9.5px;">(科研 ${this.formatDuration(info.academicMs)})</span>`;
    }

    const drillBtn = info.totalMs > 0
      ? `<button class="heat-drill-btn" data-date="${info.dKey}" title="查看该日详细网站与时间轴">下钻 ➔</button>`
      : '';

    this.elements.heatmapCellInspector.innerHTML = `
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><b>${info.dKey}</b> (${info.weekdayName}) · ${detailStr}</span> ${drillBtn}
    `;
  }

  resetHeatmapInspector() {
    if (!this.elements.heatmapCellInspector) return;
    if (this.selectedHeatmapDate) return;
    this.elements.heatmapCellInspector.innerHTML = `
      <span class="inspector-hint">悬停方格查看详情，点击下钻该日数据</span>
    `;
  }

  selectHeatmapCell(dKey, cellElement, info) {
    this.selectedHeatmapDate = dKey;
    const allCells = this.elements.heatmapGrid?.querySelectorAll('.heatmap-cell');
    if (allCells) allCells.forEach(c => c.classList.remove('cell-active'));
    if (cellElement) cellElement.classList.add('cell-active');

    this.showHeatmapInspector(info);
    this.inspectSpecificDate(dKey);
  }

  updateHeatmapLegend(mode) {
    if (!this.elements.legendMinLabel || !this.elements.legendMaxLabel) return;
    if (mode === 'academic') {
      this.elements.legendMinLabel.textContent = '0m';
      this.elements.legendMaxLabel.textContent = '4h+';
    } else if (mode === 'total') {
      this.elements.legendMinLabel.textContent = '0m';
      this.elements.legendMaxLabel.textContent = '6h+';
    } else if (mode === 'score') {
      this.elements.legendMinLabel.textContent = '<50分';
      this.elements.legendMaxLabel.textContent = '85分+';
    }
  }

  inspectSpecificDate(dKey) {
    if (!dKey) return;
    this.customInspectDate = dKey;
    this.currentPeriod = 'custom';
    this.selectedHeatmapDate = dKey;

    const allCells = this.elements.heatmapGrid?.querySelectorAll('.heatmap-cell');
    if (allCells) {
      allCells.forEach(c => {
        if (c.dataset.date === dKey) {
          c.classList.add('cell-active');
        } else {
          c.classList.remove('cell-active');
        }
      });
    }

    if (this.elements.periodBtns) {
      this.elements.periodBtns.forEach(b => b.classList.remove('active'));
    }

    const statsNavBtn = document.querySelector('.nav-btn[data-tab="statsTab"]');
    if (statsNavBtn && !statsNavBtn.classList.contains('active')) {
      statsNavBtn.click();
    }

    this.renderStatsTab();
    this.showToast(`🔍 已锁定查看 ${dKey} 历史统计与时间轴`, 'info');
  }

  renderStreakAndAchievements() {
    const displayStreak = this.computeStreak();

    if (this.elements.streakDaysVal) {
      this.elements.streakDaysVal.textContent = displayStreak;
    }

    let nextLevelName = '科研学霸 (7天)';
    let targetDays = 7;
    let prevDays = 1;

    if (displayStreak >= 60) {
      nextLevelName = '已达成最高成就 👑';
      targetDays = 60;
      prevDays = 60;
    } else if (displayStreak >= 30) {
      nextLevelName = '博士终结者 (60天)';
      targetDays = 60;
      prevDays = 30;
    } else if (displayStreak >= 14) {
      nextLevelName = '科研狂魔 (30天)';
      targetDays = 30;
      prevDays = 14;
    } else if (displayStreak >= 7) {
      nextLevelName = '自律达人 (14天)';
      targetDays = 14;
      prevDays = 7;
    }

    if (this.elements.nextLevelText) {
      const need = Math.max(0, targetDays - displayStreak);
      this.elements.nextLevelText.textContent = displayStreak >= 60 ?
        '👑 已解锁终极成就' :
        `下一等级: ${nextLevelName} (还需${need}天)`;
    }

    if (this.elements.streakLevelBar) {
      const pct = displayStreak >= 60 ? 100 : Math.min(100, Math.round(((displayStreak - prevDays) / (targetDays - prevDays || 1)) * 100));
      this.elements.streakLevelBar.style.width = `${Math.max(5, pct)}%`;
    }

    if (this.elements.achievementBadges) {
      const b1 = displayStreak >= 1 ? 'active' : '';
      const b2 = displayStreak >= 7 ? 'active' : '';
      const b3 = displayStreak >= 14 ? 'active' : '';
      const b4 = displayStreak >= 30 ? 'active' : '';
      const b5 = displayStreak >= 60 ? 'active' : '';

      this.elements.achievementBadges.innerHTML = `
        <div class="badge-item ${b1}" title="专注先锋：连续 1 天保持高效">🌱 专注先锋 (1天)</div>
        <div class="badge-item ${b2}" title="科研学霸：连续 7 天论文研读">🎓 科研学霸 (7天)</div>
        <div class="badge-item ${b3}" title="自律达人：连续 14 天坚持打卡">⚡ 自律达人 (14天)</div>
        <div class="badge-item ${b4}" title="科研狂魔：连续 30 天深度科研">🔥 科研狂魔 (30天)</div>
        <div class="badge-item ${b5}" title="博士终结者：连续 60 天巅峰专注">👑 博士终结者 (60天)</div>
      `;
    }
  }

  renderMetrics(dates, aggregatedDomains) {
    const domainList = Object.values(aggregatedDomains);
    let totalMs = 0;
    let academicMs = 0;

    domainList.forEach(d => {
      totalMs += d.timeSpent;
    });
    academicMs = this.sumCategoryMs(aggregatedDomains, 'academic');

    this.elements.metricTotalTime.textContent = this.formatDuration(totalMs);
    this.elements.metricAcademicTime.textContent = this.formatDuration(academicMs);

    const acadRatio = totalMs > 0 ? ((academicMs / totalMs) * 100).toFixed(1) : '0';
    this.elements.metricAcademicCount.textContent = `科研占比 ${acadRatio}%`;

    if (domainList.length > 0) {
      domainList.sort((a, b) => b.timeSpent - a.timeSpent);
      const top = domainList[0];
      this.elements.metricTopSite.textContent = top.domain;
      this.elements.metricTopTime.textContent = this.formatDuration(top.timeSpent);
    } else {
      this.elements.metricTopSite.textContent = '暂无';
      this.elements.metricTopTime.textContent = '--';
    }

    this.renderWeekTrend();
    this.renderFocusScore(domainList, totalMs);
  }

  renderWeekTrend() {
    let currWeekMs = 0;
    let prevWeekMs = 0;

    for (let i = 0; i < 7; i++) {
      const dKeyCurr = this.getDateKeyOffset(i);
      const dayCurr = this.rawData[dKeyCurr] || {};
      Object.entries(dayCurr).forEach(([k, v]) => { if (k !== '_timeline') currWeekMs += (v.timeSpent || 0); });

      const dKeyPrev = this.getDateKeyOffset(i + 7);
      const dayPrev = this.rawData[dKeyPrev] || {};
      Object.entries(dayPrev).forEach(([k, v]) => { if (k !== '_timeline') prevWeekMs += (v.timeSpent || 0); });
    }

    if (prevWeekMs === 0) {
      this.elements.metricWeekTrend.textContent = '本周新开始';
    } else {
      const diffRatio = ((currWeekMs - prevWeekMs) / prevWeekMs) * 100;
      const isUp = diffRatio >= 0;
      this.elements.metricWeekTrend.textContent = `较上周 ${isUp ? '📈 +' : '📉 '}${diffRatio.toFixed(0)}%`;
    }
  }

  renderFocusScore(domainList, totalMs) {
    const result = this.computeFocusScore(domainList, totalMs);
    if (result.score === null) {
      this.elements.metricFocusScore.textContent = '--';
      this.elements.metricScoreRating.textContent = result.rating;
      return;
    }
    this.elements.metricFocusScore.textContent = `${result.score}分`;
    this.elements.metricScoreRating.textContent = result.rating;
  }

  renderChartSection(periodData = null, aggregatedDomains = null) {
    if (!periodData || !aggregatedDomains) {
      const processed = this.getProcessedPeriodData();
      periodData = processed.periodData;
      aggregatedDomains = processed.aggregatedDomains;
    }

    const svg = this.elements.chartSvg;
    svg.innerHTML = '';

    if (this.currentChart === 'trend') {
      this.elements.chartTitle.textContent = '每日浏览趋势 (分钟)';
      this.drawTrendChart(svg, periodData);
    } else if (this.currentChart === 'hourly') {
      this.elements.chartTitle.textContent = '24小时活跃时段分布';
      this.drawHourlyChart(svg, aggregatedDomains);
    } else if (this.currentChart === 'category') {
      this.elements.chartTitle.textContent = '网站类型使用占比';
      this.drawCategoryChart(svg, aggregatedDomains);
    } else if (this.currentChart === 'tag') {
      this.elements.chartTitle.textContent = '🏷️ 课题标签耗时分布';
      this.drawTagChart(svg, aggregatedDomains);
    } else if (this.currentChart === 'donut') {
      this.elements.chartTitle.textContent = '网站分类矢量环形图';
      this.drawDonutChart(svg, aggregatedDomains);
    }
  }

  drawTagChart(svg, aggregatedDomains) {
    const tagMsMap = {};
    let totalMs = 0;

    Object.values(aggregatedDomains).forEach(d => {
      const tags = Array.isArray(this.settings.siteTags?.[d.domain]) ? this.settings.siteTags[d.domain] : [];
      if (tags.length > 0) {
        const share = d.timeSpent / tags.length;
        tags.forEach(t => {
          tagMsMap[t] = (tagMsMap[t] || 0) + share;
        });
      } else {
        tagMsMap['#未打标签'] = (tagMsMap['#未打标签'] || 0) + d.timeSpent;
      }
      totalMs += d.timeSpent;
    });

    const entries = Object.entries(tagMsMap);
    if (entries.length === 0 || totalMs === 0) return;

    entries.sort((a, b) => b[1] - a[1]);

    const tagColors = ['#a855f7', '#38bdf8', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#6366f1', '#94a3b8'];
    let currentY = 5;

    entries.slice(0, 7).forEach(([tag, ms], idx) => {
      const pct = (ms / totalMs) * 100;
      const color = tagColors[idx % tagColors.length];

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', '10');
      text.setAttribute('y', currentY + 10);
      text.setAttribute('font-size', '10');
      text.setAttribute('fill', 'var(--text-main)');
      text.textContent = `${tag} (${pct.toFixed(1)}%)`;
      svg.appendChild(text);

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', '140');
      rect.setAttribute('y', currentY + 2);
      rect.setAttribute('width', Math.max(3, pct * 2.0).toFixed(1));
      rect.setAttribute('height', '10');
      rect.setAttribute('rx', '4');
      rect.setAttribute('fill', color);
      svg.appendChild(rect);

      currentY += 16;
    });
  }

  getSuggestedTags(domain) {
    if (!domain) return [];
    if (this.settings.siteTags && this.settings.siteTags[domain]) {
      return this.settings.siteTags[domain];
    }
    const dLower = String(domain).toLowerCase();
    if (dLower.includes('arxiv') || dLower.includes('nature') || dLower.includes('scholar') || dLower.includes('ieee') || dLower.includes('cnki') || dLower.includes('sciencedirect')) {
      return ['#文献研读'];
    }
    if (dLower.includes('github') || dLower.includes('leetcode') || dLower.includes('stackoverflow') || dLower.includes('gitee')) {
      return ['#代码开发'];
    }
    if (dLower.includes('chatgpt') || dLower.includes('claude') || dLower.includes('deepseek') || dLower.includes('openai') || dLower.includes('perplexity')) {
      return ['#AI科研'];
    }
    return [];
  }

  drawTrendChart(svg, periodData) {
    const entries = Object.entries(periodData);
    if (entries.length === 0) return;

    const width = 360;
    const height = 120;
    const padding = 20;

    // 绘制底部水平基准轴线
    const baseline = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    baseline.setAttribute('x1', padding);
    baseline.setAttribute('y1', height - padding);
    baseline.setAttribute('x2', width - padding);
    baseline.setAttribute('y2', height - padding);
    baseline.setAttribute('stroke', 'var(--card-border)');
    baseline.setAttribute('stroke-width', '1');
    baseline.setAttribute('stroke-dasharray', '2,2');
    svg.appendChild(baseline);

    let maxMinutes = 1;
    entries.forEach(([, val]) => {
      const mins = Math.ceil(val.totalTime / 60000);
      if (mins > maxMinutes) maxMinutes = mins;
    });

    const barWidth = Math.max(4, Math.floor((width - padding * 2) / entries.length) - 4);

    entries.forEach(([dKey, val], index) => {
      const mins = val.totalTime / 60000;
      const barHeight = Math.max(3, (mins / maxMinutes) * (height - padding * 2));
      const x = padding + index * ((width - padding * 2) / entries.length) + 2;
      const y = height - padding - barHeight;

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', x);
      rect.setAttribute('y', y);
      rect.setAttribute('width', barWidth);
      rect.setAttribute('height', barHeight);
      rect.setAttribute('rx', '3');
      rect.setAttribute('fill', 'var(--primary)');
      rect.setAttribute('opacity', dKey === this.getTodayKey() ? '1' : '0.7');

      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `${dKey}: ${Math.round(mins)}分钟`;
      rect.appendChild(title);

      svg.appendChild(rect);
    });

    // 绘制首尾日期刻度
    if (entries.length > 0) {
      const firstDate = entries[0][0].slice(5);
      const lastDate = entries[entries.length - 1][0].slice(5);
      
      const startText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      startText.setAttribute('x', padding);
      startText.setAttribute('y', height - 4);
      startText.setAttribute('font-size', '9');
      startText.setAttribute('fill', 'var(--text-muted)');
      startText.textContent = firstDate;
      svg.appendChild(startText);

      if (entries.length > 1) {
        const endText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        endText.setAttribute('x', width - padding);
        endText.setAttribute('y', height - 4);
        endText.setAttribute('text-anchor', 'end');
        endText.setAttribute('font-size', '9');
        endText.setAttribute('fill', 'var(--text-muted)');
        endText.textContent = (entries[entries.length - 1][0] === this.getTodayKey()) ? '今日' : lastDate;
        svg.appendChild(endText);
      }
    }
  }

  drawHourlyChart(svg, aggregatedDomains) {
    const totalHourly = new Array(24).fill(0);
    const academicHourly = new Array(24).fill(0);

    Object.values(aggregatedDomains).forEach(d => {
      for (let h = 0; h < 24; h++) {
        totalHourly[h] += d.hourlyUsage?.[h] || 0;
        academicHourly[h] += d.hourlyByCategory?.academic?.[h] || 0;
      }
    });

    const width = 360;
    const height = 120;
    const padding = 20;
    let maxMs = 1;
    totalHourly.forEach(v => { if (v > maxMs) maxMs = v; });

    // 绘制底部水平基准轴线
    const baseline = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    baseline.setAttribute('x1', padding);
    baseline.setAttribute('y1', height - padding);
    baseline.setAttribute('x2', width - padding);
    baseline.setAttribute('y2', height - padding);
    baseline.setAttribute('stroke', 'var(--card-border)');
    baseline.setAttribute('stroke-width', '1');
    baseline.setAttribute('stroke-dasharray', '2,2');
    svg.appendChild(baseline);

    const barW = Math.floor((width - padding * 2) / 24) - 2;

    totalHourly.forEach((valMs, hour) => {
      const acadMs = academicHourly[hour];
      if (valMs <= 0) return;

      const totalH = (valMs / maxMs) * (height - padding * 2);
      const acadH = (acadMs / maxMs) * (height - padding * 2);
      const otherH = Math.max(0, totalH - acadH);

      const x = padding + hour * ((width - padding * 2) / 24) + 1;
      const yOther = height - padding - otherH;
      const yAcad = yOther - acadH;

      if (otherH > 0) {
        const rectOther = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rectOther.setAttribute('x', x);
        rectOther.setAttribute('y', yOther);
        rectOther.setAttribute('width', barW);
        rectOther.setAttribute('height', Math.max(1, otherH));
        rectOther.setAttribute('rx', '1');
        rectOther.setAttribute('fill', 'var(--primary)');
        rectOther.setAttribute('opacity', '0.75');
        svg.appendChild(rectOther);
      }

      if (acadH > 0) {
        const rectAcad = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rectAcad.setAttribute('x', x);
        rectAcad.setAttribute('y', yAcad);
        rectAcad.setAttribute('width', barW);
        rectAcad.setAttribute('height', Math.max(1, acadH));
        rectAcad.setAttribute('rx', '1');
        rectAcad.setAttribute('fill', '#8b5cf6');
        rectAcad.setAttribute('opacity', '0.95');
        svg.appendChild(rectAcad);
      }

      const hitRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hitRect.setAttribute('x', x);
      hitRect.setAttribute('y', height - padding - totalH);
      hitRect.setAttribute('width', barW);
      hitRect.setAttribute('height', Math.max(2, totalH));
      hitRect.setAttribute('fill', 'transparent');

      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      const totalMins = Math.round(valMs / 60000);
      const acadMins = Math.round(acadMs / 60000);
      title.textContent = `${hour}:00 - ${hour + 1}:00 : 🎓科研 ${acadMins}m / 总计 ${totalMins}m`;
      hitRect.appendChild(title);

      svg.appendChild(hitRect);
    });

    // 绘制 24 小时刻度文字 (00:00, 06:00, 12:00, 18:00, 24:00)
    const tickHours = [0, 6, 12, 18, 23];
    const tickLabels = ['00:00', '06:00', '12:00', '18:00', '24:00'];
    tickHours.forEach((th, idx) => {
      const tx = padding + (th / 23) * (width - padding * 2);
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', tx);
      text.setAttribute('y', height - 4);
      text.setAttribute('font-size', '9');
      text.setAttribute('fill', 'var(--text-muted)');
      text.setAttribute('text-anchor', idx === 0 ? 'start' : (idx === tickHours.length - 1 ? 'end' : 'middle'));
      text.textContent = tickLabels[idx];
      svg.appendChild(text);
    });
  }

  drawCategoryChart(svg, aggregatedDomains) {
    const cats = {
      academic: { label: '🎓 学术科研', ms: 0, color: '#8b5cf6' },
      work: { label: '💻 工作学习', ms: 0, color: '#10b981' },
      social: { label: '💬 社交通讯', ms: 0, color: '#38bdf8' },
      video: { label: '📹 视频娱乐', ms: 0, color: '#ff6b4a' },
      shopping: { label: '🛍️ 购物消费', ms: 0, color: '#f59e0b' },
      news: { label: '📰 新闻资讯', ms: 0, color: '#0ea5e9' },
      other: { label: '❓ 其他网站', ms: 0, color: '#94a3b8' }
    };

    let totalMs = 0;
    Object.values(aggregatedDomains).forEach(d => {
      Object.entries(d.timeByCategory || { other: d.timeSpent }).forEach(([c, ms]) => {
        if (cats[c]) {
          cats[c].ms += ms;
          totalMs += ms;
        }
      });
    });

    if (totalMs === 0) return;

    let currentY = 5;
    Object.values(cats).forEach(cat => {
      if (cat.ms === 0) return;
      const pct = (cat.ms / totalMs) * 100;

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', '10');
      text.setAttribute('y', currentY + 10);
      text.setAttribute('font-size', '10');
      text.setAttribute('fill', 'var(--text-main)');
      text.textContent = `${cat.label} (${pct.toFixed(1)}%)`;
      svg.appendChild(text);

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', '130');
      rect.setAttribute('y', currentY + 2);
      rect.setAttribute('width', (pct * 2.1).toFixed(1));
      rect.setAttribute('height', '10');
      rect.setAttribute('rx', '4');
      rect.setAttribute('fill', cat.color);
      svg.appendChild(rect);

      currentY += 16;
    });
  }

  drawDonutChart(svg, aggregatedDomains) {
    const cats = [
      { key: 'academic', label: '科研', ms: 0, color: '#8b5cf6' },
      { key: 'work', label: '工作', ms: 0, color: '#10b981' },
      { key: 'social', label: '社交', ms: 0, color: '#38bdf8' },
      { key: 'video', label: '视频', ms: 0, color: '#ff6b4a' },
      { key: 'shopping', label: '购物', ms: 0, color: '#f59e0b' },
      { key: 'news', label: '资讯', ms: 0, color: '#0ea5e9' },
      { key: 'other', label: '其他', ms: 0, color: '#94a3b8' }
    ];

    let totalMs = 0;
    Object.values(aggregatedDomains).forEach(d => {
      Object.entries(d.timeByCategory || { other: d.timeSpent }).forEach(([c, ms]) => {
        const found = cats.find(item => item.key === c);
        if (found) {
          found.ms += ms;
          totalMs += ms;
        }
      });
    });

    if (totalMs === 0) return;

    const cx = 80;
    const cy = 60;
    const radius = 40;
    const circumference = 2 * Math.PI * radius;

    let cumulativeAngle = 0;

    cats.forEach(cat => {
      if (cat.ms === 0) return;
      const ratio = cat.ms / totalMs;
      const strokeDasharray = `${ratio * circumference} ${circumference}`;
      const strokeDashoffset = -cumulativeAngle * circumference;

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', cx);
      circle.setAttribute('cy', cy);
      circle.setAttribute('r', radius);
      circle.setAttribute('fill', 'transparent');
      circle.setAttribute('stroke', cat.color);
      circle.setAttribute('stroke-width', '16');
      circle.setAttribute('stroke-dasharray', strokeDasharray);
      circle.setAttribute('stroke-dashoffset', strokeDashoffset);

      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `${cat.label}: ${(ratio * 100).toFixed(1)}%`;
      circle.appendChild(title);

      svg.appendChild(circle);
      cumulativeAngle += ratio;
    });

    let legY = 12;
    cats.filter(c => c.ms > 0).forEach(cat => {
      const pct = ((cat.ms / totalMs) * 100).toFixed(1);

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', '160');
      rect.setAttribute('y', legY);
      rect.setAttribute('width', '10');
      rect.setAttribute('height', '10');
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', cat.color);
      svg.appendChild(rect);

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', '176');
      text.setAttribute('y', legY + 9);
      text.setAttribute('font-size', '10');
      text.setAttribute('fill', 'var(--text-main)');
      text.textContent = `${cat.label} ${pct}%`;
      svg.appendChild(text);

      legY += 15;
    });
  }

  renderWebsitesList(aggregatedDomains = null) {
    if (!aggregatedDomains) {
      aggregatedDomains = this.getProcessedPeriodData().aggregatedDomains;
    }

    let domainList = Object.values(aggregatedDomains);
    let totalMs = 0;
    domainList.forEach(d => totalMs += d.timeSpent);

    if (this.currentCategory !== 'all') {
      domainList = domainList.filter(d => d.category === this.currentCategory);
    }

    if (this.searchQuery) {
      domainList = domainList.filter(d =>
        d.domain.toLowerCase().includes(this.searchQuery) ||
        (d.lastTitle && d.lastTitle.toLowerCase().includes(this.searchQuery))
      );
    }

    if (this.currentSort === 'time') {
      domainList.sort((a, b) => b.timeSpent - a.timeSpent);
    } else {
      domainList.sort((a, b) => b.visits - a.visits);
    }

    const container = this.elements.websitesList;
    const emptyState = this.elements.emptyState;

    if (domainList.length === 0) {
      container.innerHTML = '';
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';

    const catLabels = {
      academic: '🎓科研', work: '💻工作', social: '💬社交', video: '📹视频',
      shopping: '🛍️购物', news: '📰资讯', other: '网页'
    };

    container.innerHTML = domainList.map((item, index) => {
      const rank = index + 1;
      let rankHtml = '';
      if (rank === 1) rankHtml = `<span class="rank-badge rank-1" title="Top 1 耗时排名">🥇</span>`;
      else if (rank === 2) rankHtml = `<span class="rank-badge rank-2" title="Top 2 耗时排名">🥈</span>`;
      else if (rank === 3) rankHtml = `<span class="rank-badge rank-3" title="Top 3 耗时排名">🥉</span>`;
      else rankHtml = `<span class="rank-badge rank-normal">${rank}</span>`;

      const pct = totalMs > 0 ? ((item.timeSpent / totalMs) * 100).toFixed(1) : '0';
      const durationStr = this.formatDuration(item.timeSpent);
      const faviconUrl = this.getFaviconUrl(item.domain);
      const initialLetter = item.domain.charAt(0).toUpperCase();

      const catClass = item.category === 'academic' ? 'cat-academic' : '';
      const safeDomain = this.escapeHtml(item.domain);

      const tags = this.settings.siteTags?.[item.domain] || [];
      const tagsHtml = tags.map(t => `<span class="cat-badge" style="background: rgba(168,85,247,0.15); color: #a855f7;">${this.escapeHtml(t)}</span>`).join('');

      return `
        <div class="website-item" data-domain-detail="${item.domain}">
          ${rankHtml}
          <div class="site-icon-wrapper">
            <img src="${faviconUrl}" alt="${safeDomain}" class="site-favicon">
            <span class="site-fallback-icon" style="display:none">${initialLetter}</span>
          </div>

          <div class="site-body">
            <div class="site-title-row">
              <div style="display:flex; align-items:center; gap:4px; min-width:0; flex:1;">
                <span class="site-name-text truncate" title="${safeDomain}">${safeDomain}</span>
                <a href="https://${safeDomain}" target="_blank" class="site-direct-link" title="在新标签页中打开 ${safeDomain}" data-direct-domain="${safeDomain}">↗</a>
              </div>
              <span class="site-time-text">${durationStr}</span>
            </div>
            
            <div class="progress-track">
              <div class="progress-fill" style="width: ${pct}%;"></div>
            </div>

            <div class="site-meta-row">
              <div style="display:flex; gap:4px; align-items:center; min-width:0; flex:1;">
                <span class="cat-badge ${catClass}">${catLabels[item.category] || '网页'}</span>
                ${tagsHtml}
              </div>
              <span>占比 ${pct}% • 访问 ${item.visits || 0}次</span>
            </div>
          </div>

          <div class="hover-actions">
            <button class="hover-btn" title="一键设为30分钟限制" data-quick-limit="${item.domain}">🛑 30m</button>
            <button class="hover-btn" title="一键加入黑名单" data-quick-black="${item.domain}">🛡️ 屏蔽</button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.site-favicon').forEach(img => {
      img.addEventListener('error', () => {
        img.style.display = 'none';
        if (img.nextElementSibling) {
          img.nextElementSibling.style.display = 'inline-block';
        }
      });
    });

    container.querySelectorAll('.site-direct-link').forEach(link => {
      link.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const domain = link.dataset.directDomain;
        if (domain) {
          chrome.tabs.create({ url: `https://${domain}` });
        }
      });
    });

    container.querySelectorAll('.hover-actions').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
      });
    });

    container.querySelectorAll('[data-domain-detail]').forEach(el => {
      el.addEventListener('click', () => {
        const domain = el.dataset.domainDetail;
        this.openDomainDetailModal(domain, aggregatedDomains[domain]);
      });
    });

    container.querySelectorAll('[data-quick-limit]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const domain = e.target.dataset.quickLimit;
        if (!this.settings.dailyLimits) this.settings.dailyLimits = { domains: {} };
        if (!this.settings.dailyLimits.domains) this.settings.dailyLimits.domains = {};
        this.settings.dailyLimits.domains[domain] = 1800000;
        this.updateSetting('dailyLimits', this.settings.dailyLimits);
        this.renderDomainLimitsList();
        this.showToast(`已快捷限制 ${domain} 每日 30 分钟`, 'success');
      });
    });

    container.querySelectorAll('[data-quick-black]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const domain = e.target.dataset.quickBlack;
        if (!this.settings.blackList) this.settings.blackList = [];
        if (!this.settings.blackList.includes(domain)) {
          this.settings.blackList.push(domain);
          this.updateSetting('blackList', this.settings.blackList);
          this.renderBlacklistTags();
          this.renderStatsTab();
          this.showToast(`已一键将 ${domain} 加入黑名单`, 'success');
        }
      });
    });
  }

  openDomainDetailModal(domain, data) {
    if (!domain || !data) return;

    this.currentInspectingDomain = domain;
    this.elements.detailDomainName.textContent = domain;
    if (this.elements.openDomainUrlBtn) {
      this.elements.openDomainUrlBtn.href = domain.startsWith('http') ? domain : 'https://' + domain;
    }
    this.elements.detailTotalTime.textContent = this.formatDuration(data.timeSpent);
    this.elements.detailVisits.textContent = `${data.visits || 0} 次`;

    if (this.elements.detailNoteInput) {
      this.elements.detailNoteInput.value = this.settings.siteNotes?.[domain] || '';
    }
    if (this.elements.detailTagsInput) {
      const tags = this.settings.siteTags?.[domain] || [];
      this.elements.detailTagsInput.value = Array.isArray(tags) ? tags.join(', ') : '';
      const suggested = this.getSuggestedTags(domain);
      this.elements.detailTagsInput.placeholder = suggested.length
        ? `可参考：${suggested.join(', ')}`
        : '课题标签，逗号分隔，如 #Diffusion模型, #NeurIPS投稿';
    }

    if (this.elements.detailCategorySelect) {
      this.elements.detailCategorySelect.value = this.settings.customCategories?.[domain] || data.category || 'other';
      this.elements.detailCategorySelect.onchange = (e) => {
        const newCat = e.target.value;
        if (!this.settings.customCategories) this.settings.customCategories = {};
        this.settings.customCategories[domain] = newCat;
        this.updateSetting('customCategories', this.settings.customCategories);
        this.renderStatsTab();
        this.showToast(`已将 ${domain} 重新分类`, 'success');
      };
    }

    const avgSessionMs = Math.round(data.timeSpent / (data.visits || 1));
    this.elements.detailAvgSession.textContent = this.formatDuration(avgSessionMs);

    const svg = this.elements.detailChartSvg;
    svg.innerHTML = '';

    const anchor = (this.currentPeriod === 'custom' && this.customInspectDate) ? this.customInspectDate : this.getTodayKey();
    const last7Days = this.recentDateKeys(anchor, 7);
    const chartTitle = document.getElementById('detailChartTitle');
    if (chartTitle) {
      chartTitle.textContent = `${last7Days[0].slice(5)} 至 ${last7Days[last7Days.length - 1].slice(5)} 每日浏览`;
    }

    let maxMs = 1;
    const historyMs = last7Days.map(dKey => {
      const dayData = this.rawData[dKey] || {};
      const spent = dayData[domain]?.timeSpent || 0;
      if (spent > maxMs) maxMs = spent;
      return { dKey, spent };
    });

    const height = 80;
    const barW = 24;

    historyMs.forEach((item, index) => {
      const barH = Math.max(2, (item.spent / maxMs) * (height - 24));
      const x = index * 38 + 10;
      const y = height - 18 - barH;

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', x);
      rect.setAttribute('y', y);
      rect.setAttribute('width', barW);
      rect.setAttribute('height', barH);
      rect.setAttribute('rx', '3');
      rect.setAttribute('fill', item.dKey === anchor ? '#8b5cf6' : 'var(--primary)');

      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `${item.dKey}: ${this.formatDuration(item.spent)}`;
      rect.appendChild(title);
      svg.appendChild(rect);

      // 标注清晰日期字样 (如 "今日", "07-24")
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      const dateShort = item.dKey.slice(5);
      text.setAttribute('x', x + barW / 2);
      text.setAttribute('y', height - 2);
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('font-size', '9');
      text.setAttribute('fill', 'var(--text-secondary, rgba(255,255,255,0.7))');
      text.textContent = (item.dKey === this.getTodayKey()) ? '今日' : (item.dKey === anchor ? '查看' : dateShort);
      svg.appendChild(text);
    });

    this.renderDetailTimeline(domain);
    this.elements.domainDetailModal.style.display = 'flex';
  }

  saveSiteNote() {
    const domain = this.currentInspectingDomain;
    if (!domain) return;
    const note = this.elements.detailNoteInput ? this.elements.detailNoteInput.value.trim() : '';
    const siteNotes = { ...(this.settings.siteNotes || {}) };
    if (note) siteNotes[domain] = note;
    else delete siteNotes[domain];

    const rawTags = this.elements.detailTagsInput ? this.elements.detailTagsInput.value : '';
    const tags = String(rawTags).split(/[,，]/).map(item => item.trim()).filter(Boolean).slice(0, 8);
    const siteTags = { ...(this.settings.siteTags || {}) };
    if (tags.length) siteTags[domain] = tags;
    else delete siteTags[domain];

    this.updateSettings({ siteNotes, siteTags }).then(() => {
      this.renderStatsTab();
      this.showToast(`已保存 ${domain} 的备注与课题标签`, 'success');
    });
  }

  async resetSingleDomainData(domain) {
    if (!domain) return;
    try {
      const res = await chrome.storage.local.get(null);
      const updates = {};
      Object.keys(res).forEach(k => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
          const dayObj = res[k];
          if (dayObj && typeof dayObj === 'object' && (dayObj[domain] || Array.isArray(dayObj._timeline))) {
            const cleanObj = { ...dayObj };
            delete cleanObj[domain];
            if (Array.isArray(cleanObj._timeline)) {
              cleanObj._timeline = cleanObj._timeline.filter(event => event && event.domain !== domain);
            }
            updates[k] = cleanObj;
          }
        }
      });
      await chrome.storage.local.set(updates);
      this.elements.domainDetailModal.style.display = 'none';
      await this.loadAllData();
      this.showToast(`已成功重置 ${domain} 的所有历史数据！`, 'success');
    } catch (e) {
      this.showToast('重置单站数据失败', 'error');
    }
  }

  formatDuration(milliseconds) {
    if (!milliseconds || milliseconds <= 0) return '0秒';
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      const remMins = minutes % 60;
      return `${hours}小时${remMins}分钟`;
    } else if (minutes > 0) {
      return `${minutes}分钟`;
    } else {
      return `${seconds}秒`;
    }
  }

  async loadPomodoroState() {
    try {
      const res = await chrome.storage.local.get(['pomodoro_state']);
      if (res.pomodoro_state) {
        this.syncPomodoroUI(res.pomodoro_state);
      }
    } catch (e) { }
  }

  playPomodoroChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this._chimeCtx) this._chimeCtx = new AudioCtx();
      const ctx = this._chimeCtx;
      if (ctx.state === 'suspended') ctx.resume();

      const playNote = (freq, startTime, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.15, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      playNote(523.25, now, 0.4);       // C5
      playNote(659.25, now + 0.15, 0.4); // E5
      playNote(783.99, now + 0.3, 0.8);  // G5
    } catch (e) { }
  }

  getRandomQuote() {
    const quotes = [
      '“科研是一场马拉松，唯有沉心专注，方能登峰造极。”',
      '“Paper writing is a marathon, not a sprint.”',
      '“日拱一卒，功不唐捐；每日推进一点论文。”',
      '“Deep work is the superpower of the 21st century.”',
      '“沉心研读文献，构建扎实的理论基石。”',
      '“Success is the sum of small efforts, repeated day in and day out.”',
      '“灵感来自于不懈的思考与大量的文献阅读。”',
      '“保持专注，享受破解科研难题的时刻。”'
    ];
    return quotes[Math.floor(Math.random() * quotes.length)];
  }

  syncPomodoroUI(pState) {
    if (!pState) return;
    this.pomodoroState = pState;

    this.elements.pomoPresetBtns.forEach(btn => {
      const mins = parseInt(btn.dataset.mins, 10);
      btn.classList.toggle('active', mins === pState.durationMins);
    });

    let statusMsg = '准备就绪';
    let btnMsg = '开始专注';

    if (pState.isRunning && !pState.isPaused && pState.endTime) {
      btnMsg = '暂停';
      statusMsg = '🔥 科研论文沉浸专注中...';
    } else if (pState.isPaused) {
      btnMsg = '继续专注';
      statusMsg = '已暂停';
    }

    this.elements.pomoStartBtn.textContent = btnMsg;
    this.elements.pomoStatusText.textContent = statusMsg;

    this.updatePomoDisplay();
  }

  startPomodoroUiTimer() {
    if (this.pomoUiInterval) clearInterval(this.pomoUiInterval);
    this.pomoUiInterval = setInterval(() => {
      this.updatePomoDisplay();
    }, 1000);
  }

  updatePomoDisplay() {
    if (!this.pomodoroState) return;
    const pState = this.pomodoroState;
    let secondsLeft = pState.remainingSecs || (pState.durationMins ? pState.durationMins * 60 : 1500);

    if (pState.isRunning && !pState.isPaused && pState.endTime) {
      secondsLeft = Math.max(0, Math.ceil((pState.endTime - Date.now()) / 1000));
      if (secondsLeft === 0 && !this._hasChimed) {
        this._hasChimed = true;
        this.playPomodoroChime();
      } else if (secondsLeft > 0) {
        this._hasChimed = false;
      }
    }

    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    const str = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    this.elements.pomoTimerDisplay.textContent = str;
  }

  setPomodoroPreset(mins) {
    chrome.runtime.sendMessage({ type: 'POMODORO_SET_PRESET', mins }).catch(() => { });
    this.showToast(`番茄钟设定为 ${mins} 分钟`, 'info');
  }

  togglePomodoro() {
    chrome.runtime.sendMessage({ type: 'POMODORO_TOGGLE' }).catch(() => { });
  }

  resetPomodoro() {
    chrome.runtime.sendMessage({ type: 'POMODORO_RESET' }).catch(() => { });
    this.showToast('番茄钟已重置', 'info');
  }

  saveGlobalLimit() {
    const val = parseInt(this.elements.globalLimitInput.value, 10) || 0;
    const ms = val * 60000;

    if (!this.settings.dailyLimits) this.settings.dailyLimits = {};
    this.settings.dailyLimits.global = ms;

    this.updateSetting('dailyLimits', this.settings.dailyLimits);
    this.showToast(val > 0 ? `全局限额设置为 ${val} 分钟` : '已清除全局限制', 'success');
  }

  addDomainLimit() {
    const domain = this.elements.domainLimitName.value.trim().toLowerCase();
    const mins = parseInt(this.elements.domainLimitTime.value, 10);

    if (!domain || !mins) {
      this.showToast('请输入有效的域名与限额分钟', 'error');
      return;
    }

    if (!this.settings.dailyLimits) this.settings.dailyLimits = { domains: {} };
    if (!this.settings.dailyLimits.domains) this.settings.dailyLimits.domains = {};

    this.settings.dailyLimits.domains[domain] = mins * 60000;
    this.updateSetting('dailyLimits', this.settings.dailyLimits);

    this.elements.domainLimitName.value = '';
    this.elements.domainLimitTime.value = '';
    this.renderDomainLimitsList();
    this.showToast(`已成功限制 ${domain} ${mins} 分钟`, 'success');
  }

  renderDomainLimitsList() {
    const limits = this.settings.dailyLimits?.domains || {};
    const container = this.elements.domainLimitsList;
    const entries = Object.entries(limits);

    if (entries.length === 0) {
      container.innerHTML = '<div class="section-desc">暂未设定特定网站限制</div>';
      return;
    }

    container.innerHTML = entries.map(([domain, ms]) => `
      <div class="limit-item">
        <span><b>${this.escapeHtml(domain)}</b> : ${Math.round(ms / 60000)} 分钟/天</span>
        <button class="icon-btn" data-del-domain="${this.escapeHtml(domain)}">❌</button>
      </div>
    `).join('');

    container.querySelectorAll('[data-del-domain]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const d = e.target.dataset.delDomain;
        delete this.settings.dailyLimits.domains[d];
        this.updateSetting('dailyLimits', this.settings.dailyLimits);
        this.renderDomainLimitsList();
      });
    });
  }

  addCustomCategory() {
    const domain = this.elements.customCatName.value.trim().toLowerCase();
    const cat = this.elements.customCatSelect.value;

    if (!domain) {
      this.showToast('请输入有效的域名', 'error');
      return;
    }

    if (!this.settings.customCategories) this.settings.customCategories = {};
    this.settings.customCategories[domain] = cat;

    this.updateSetting('customCategories', this.settings.customCategories);
    this.renderCustomCategoryTags();
    this.elements.customCatName.value = '';
    this.renderStatsTab();
    this.showToast(`已设置 ${domain} 为 ${cat} 分类`, 'success');
  }

  renderCustomCategoryTags() {
    const cats = this.settings.customCategories || {};
    const container = this.elements.customCatTags;
    const entries = Object.entries(cats);

    const catLabels = {
      academic: '🎓科研', work: '💻工作', social: '💬社交', video: '📹视频',
      shopping: '🛍️购物', news: '📰资讯'
    };

    if (entries.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = entries.map(([d, c]) => `
      <div class="tag-item">
        <span>${this.escapeHtml(d)} (${this.escapeHtml(catLabels[c] || c)})</span>
        <span class="tag-remove" data-del-cat="${this.escapeHtml(d)}">×</span>
      </div>
    `).join('');

    container.querySelectorAll('[data-del-cat]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const domain = e.target.dataset.delCat;
        delete this.settings.customCategories[domain];
        this.updateSetting('customCategories', this.settings.customCategories);
        this.renderCustomCategoryTags();
        this.renderStatsTab();
      });
    });
  }

  addBlacklistDomain() {
    const val = this.elements.blacklistInput.value.trim().toLowerCase();
    if (!val) return;

    if (!this.settings.blackList) this.settings.blackList = [];
    if (!this.settings.blackList.includes(val)) {
      this.settings.blackList.push(val);
      this.updateSetting('blackList', this.settings.blackList);
      this.renderBlacklistTags();
      this.elements.blacklistInput.value = '';
      this.showToast(`已添加 ${val} 至黑名单`, 'success');
    }
  }

  renderBlacklistTags() {
    const list = this.settings.blackList || [];
    const container = this.elements.blacklistTags;

    container.innerHTML = list.map(item => `
      <div class="tag-item">
        <span>${this.escapeHtml(item)}</span>
        <span class="tag-remove" data-del-tag="${this.escapeHtml(item)}">×</span>
      </div>
    `).join('');

    container.querySelectorAll('[data-del-tag]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tag = e.target.dataset.delTag;
        this.settings.blackList = this.settings.blackList.filter(t => t !== tag);
        this.updateSetting('blackList', this.settings.blackList);
        this.renderBlacklistTags();
      });
    });
  }

  downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async exportJSONData() {
    try {
      const res = await chrome.storage.local.get(null);
      this.downloadTextFile(
        `website-timer-phd-backup-${this.getTodayKey()}.json`,
        JSON.stringify(res, null, 2),
        'application/json'
      );
      this.showToast('JSON 数据导出成功！', 'success');
    } catch (e) {
      this.showToast('数据导出失败', 'error');
    }
  }

  exportCSVData() {
    try {
      const { aggregatedDomains } = this.getProcessedPeriodData();
      const domainList = Object.values(aggregatedDomains);

      if (domainList.length === 0) {
        this.showToast('暂无可导出的数据', 'error');
        return;
      }

      domainList.sort((a, b) => b.timeSpent - a.timeSpent);

      const catLabels = {
        academic: '学术科研', work: '工作学习', social: '社交通讯', video: '视频娱乐',
        shopping: '购物消费', news: '新闻资讯', other: '其他网页'
      };

      let csvContent = "\uFEFF域名,网页标题,分类,浏览时长(分钟),停留秒数,访问次数,平均停留(秒)\n";

      domainList.forEach(item => {
        const mins = (item.timeSpent / 60000).toFixed(1);
        const secs = Math.round(item.timeSpent / 1000);
        const visits = item.visits || 0;
        const avgSecs = visits > 0 ? Math.round(secs / visits) : secs;
        const catName = catLabels[item.category] || '其他';
        csvContent += [
          this.csvCell(item.domain),
          this.csvCell(item.lastTitle || item.domain),
          this.csvCell(catName),
          mins,
          secs,
          visits,
          avgSecs
        ].join(',') + '\n';
      });

      this.downloadTextFile(
        `website-timer-phd-report-${this.getTodayKey()}.csv`,
        csvContent,
        'text/csv;charset=utf-8'
      );
      this.showToast('CSV 报表导出成功！', 'success');
    } catch (e) {
      this.showToast('CSV 导出失败', 'error');
    }
  }

  exportSingleDomainCSV() {
    const domain = this.currentInspectingDomain;
    if (!domain) return;

    let csv = "\uFEFF日期,域名,浏览时长(分钟),停留秒数,访问次数\n";
    const anchor = (this.currentPeriod === 'custom' && this.customInspectDate) ? this.customInspectDate : this.getTodayKey();
    const last7Days = this.recentDateKeys(anchor, 7);

    last7Days.forEach(dKey => {
      const dayData = this.rawData[dKey] || {};
      const item = dayData[domain] || {};
      const ms = item.timeSpent || 0;
      const mins = (ms / 60000).toFixed(1);
      const secs = Math.round(ms / 1000);
      const visits = item.visits || 0;
      csv += `"${dKey}","${domain}",${mins},${secs},${visits}\n`;
    });

    this.downloadTextFile(
      `website-timer-${domain}-7day-report.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    this.showToast(`单站 ${domain} 7天历史 CSV 报表导出成功！`, 'success');
  }

  // 📋 一键提取格式化今日学术科研与工作日报并复制到系统剪贴板 (便于微信/飞书/Slack团队汇报)
  async copyDailyResearchSummary() {
    try {
      const todayKey = this.getTodayKey();
      const todayObj = this.rawData[todayKey] || {};
      const domains = [];
      let totalMs = 0;
      let academicMs = 0;
      let workMs = 0;

      Object.entries(todayObj).forEach(([domain, data]) => {
        if (domain === '_timeline') return;
        const spent = data.timeSpent || 0;
        const cat = this.getDomainCategory(domain, data);
        totalMs += spent;
        if (cat === 'academic') academicMs += spent;
        else if (cat === 'work') workMs += spent;
        domains.push({ domain, timeSpent: spent, visits: data.visits || 0, category: cat });
      });

      if (totalMs === 0) {
        this.showToast('今日暂无浏览数据可生成科研日报', 'error');
        return;
      }

      domains.sort((a, b) => b.timeSpent - a.timeSpent);
      const acadRatio = ((academicMs / totalMs) * 100).toFixed(1);
      const todayProcessed = this.getProcessedPeriodData('today');
      const todayFocus = this.computeFocusScore(
        Object.values(todayProcessed.aggregatedDomains),
        todayProcessed.totalMs
      );
      const streak = this.computeStreak();
      const score = todayFocus.score === null ? '--' : `${todayFocus.score}分`;
      const scoreRating = todayFocus.rating;

      let text = `🎓【今日科研与工作简报】(${todayKey})\n`;
      text += `• 总体浏览时长：${this.formatDuration(totalMs)}\n`;
      text += `• 🎓学术科研时长：${this.formatDuration(academicMs)} (占比 ${acadRatio}%)\n`;
      text += `• 💻工作学习时长：${this.formatDuration(workMs)}\n`;
      text += `• 🎯专注评分：${score} (${scoreRating})\n`;
      text += `• 🔥连续专注打卡：${streak} 天\n\n`;
      text += `🏆 核心投入网站 Top 5：\n`;

      const siteNotes = this.settings.siteNotes || {};
      domains.slice(0, 5).forEach((item, index) => {
        const note = siteNotes[item.domain] ? ` [${siteNotes[item.domain]}]` : '';
        text += `  ${index + 1}. ${item.domain} (${this.formatDuration(item.timeSpent)}, ${item.visits}次)${note}\n`;
      });

      text += `\n-- 来自 [网站使用时长统计器 博士科研版]`;

      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        this.showToast('📋 今日科研日报已复制到剪贴板！可直接粘贴至周报/群聊', 'success');
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        this.showToast('📋 今日科研日报已复制到剪贴板！', 'success');
      }
    } catch (e) {
      this.showToast('复制科研日报失败', 'error');
    }
  }

  openSharePosterModal() {
    const modal = this.elements.sharePosterModal;
    const canvas = this.elements.sharePosterCanvas;
    if (!modal || !canvas) return;

    this.posterPeriod = this.currentPeriod;
    if (this.elements.posterPeriodSelect) {
      this.elements.posterPeriodSelect.value = this.posterPeriod;
    }
    if (this.elements.posterThemeSelect) {
      this.elements.posterThemeSelect.value = this.posterTheme || 'cyber';
    }

    this.renderSharePosterToCanvas(canvas);
    modal.style.display = 'flex';
  }

  downloadPosterImage() {
    const canvas = this.elements.sharePosterCanvas;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      const pTag = this.posterPeriod || 'today';
      link.download = `website-timer-${pTag}-${this.getTodayKey()}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
      this.showToast('📸 高清打卡战报图片已下载！', 'success');
    } catch (e) {
      this.showToast('下载图片失败', 'error');
    }
  }

  copyPosterToClipboard() {
    const canvas = this.elements.sharePosterCanvas;
    if (!canvas) return;
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          this.downloadPosterImage();
          return;
        }
        try {
          if (navigator.clipboard && navigator.clipboard.write) {
            await navigator.clipboard.write([
              new ClipboardItem({ 'image/png': blob })
            ]);
            this.showToast('📋 战报海报图片已复制到剪贴板！可直接粘贴至微信/飞书', 'success');
          } else {
            this.downloadPosterImage();
          }
        } catch (err) {
          this.downloadPosterImage();
        }
      }, 'image/png');
    } catch (e) {
      this.downloadPosterImage();
    }
  }

  renderSharePosterToCanvas(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = 750;
    const height = 1080;
    canvas.width = width;
    canvas.height = height;

    const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "WenQuanYi Micro Hei", sans-serif';

    const activePeriod = this.posterPeriod || this.currentPeriod;
    const { aggregatedDomains, totalMs } = this.getProcessedPeriodData(activePeriod);
    const domainList = Object.values(aggregatedDomains);
    domainList.sort((a, b) => b.timeSpent - a.timeSpent);

    const academicMs = this.sumCategoryMs(aggregatedDomains, 'academic');

    const acadRatio = totalMs > 0 ? ((academicMs / totalMs) * 100).toFixed(1) : '0';
    const focus = this.computeFocusScore(domainList, totalMs);
    const streak = this.computeStreak();
    const scoreText = focus.score === null ? '--' : `${focus.score}分`;
    const scoreRating = focus.rating;

    // 学术荣誉称号评定
    const academicHoursNum = academicMs / 3600000;
    let honorBadge = '🌱 启航研习';
    if (academicHoursNum >= 6) {
      honorBadge = '🌟 泰山北斗 · 宗师学者';
    } else if (academicHoursNum >= 4) {
      honorBadge = '🏆 登峰造极 · 领军学者';
    } else if (academicHoursNum >= 2) {
      honorBadge = '🎯 笃行不怠 · 骨干研读';
    } else if (academicHoursNum >= 0.8) {
      honorBadge = '📖 渐入佳境 · 潜心笃学';
    }

    const roundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r);
      ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h);
      ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    };

    // 战报主题配色库
    const themeKey = this.posterTheme || 'cyber';
    const posterThemes = {
      cyber: {
        bg1: '#0a0f1d', bg2: '#151c33', bg3: '#0b0f1a',
        glow1: 'rgba(168, 85, 247, 0.35)', glow2: 'rgba(99, 102, 241, 0.25)',
        badgeBg: 'rgba(168, 85, 247, 0.2)', badgeBorder: 'rgba(168, 85, 247, 0.4)', badgeText: '#c084fc',
        cardBg: 'rgba(255, 255, 255, 0.05)', cardBorder: 'rgba(255, 255, 255, 0.1)',
        barStart: '#8b5cf6', barEnd: '#c084fc',
        quoteBg: 'rgba(99, 102, 241, 0.12)', quoteBorder: 'rgba(99, 102, 241, 0.28)', quoteText: '#818cf8'
      },
      purple: {
        bg1: '#12072b', bg2: '#25124f', bg3: '#14082e',
        glow1: 'rgba(217, 70, 239, 0.35)', glow2: 'rgba(139, 92, 246, 0.3)',
        badgeBg: 'rgba(217, 70, 239, 0.2)', badgeBorder: 'rgba(217, 70, 239, 0.45)', badgeText: '#f0abfc',
        cardBg: 'rgba(255, 255, 255, 0.06)', cardBorder: 'rgba(217, 70, 239, 0.22)',
        barStart: '#d946ef', barEnd: '#f472b6',
        quoteBg: 'rgba(139, 92, 246, 0.15)', quoteBorder: 'rgba(139, 92, 246, 0.35)', quoteText: '#c084fc'
      },
      sunset: {
        bg1: '#1c0c08', bg2: '#33160e', bg3: '#180a07',
        glow1: 'rgba(249, 115, 22, 0.35)', glow2: 'rgba(225, 29, 72, 0.25)',
        badgeBg: 'rgba(249, 115, 22, 0.2)', badgeBorder: 'rgba(249, 115, 22, 0.4)', badgeText: '#fdba74',
        cardBg: 'rgba(255, 255, 255, 0.05)', cardBorder: 'rgba(249, 115, 22, 0.2)',
        barStart: '#f97316', barEnd: '#fb7185',
        quoteBg: 'rgba(249, 115, 22, 0.12)', quoteBorder: 'rgba(249, 115, 22, 0.3)', quoteText: '#fb923c'
      },
      emerald: {
        bg1: '#041a12', bg2: '#0a2e21', bg3: '#041710',
        glow1: 'rgba(16, 185, 129, 0.35)', glow2: 'rgba(6, 182, 212, 0.25)',
        badgeBg: 'rgba(16, 185, 129, 0.2)', badgeBorder: 'rgba(16, 185, 129, 0.4)', badgeText: '#6ee7b7',
        cardBg: 'rgba(255, 255, 255, 0.05)', cardBorder: 'rgba(16, 185, 129, 0.2)',
        barStart: '#10b981', barEnd: '#2dd4bf',
        quoteBg: 'rgba(16, 185, 129, 0.12)', quoteBorder: 'rgba(16, 185, 129, 0.3)', quoteText: '#34d399'
      }
    };

    const curTheme = posterThemes[themeKey] || posterThemes.cyber;

    // 1. 深邃暗夜背景渐变
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, curTheme.bg1);
    bgGrad.addColorStop(0.5, curTheme.bg2);
    bgGrad.addColorStop(1, curTheme.bg3);
    ctx.fillStyle = bgGrad;
    roundRect(0, 0, width, height, 28);
    ctx.fill();

    // 2. 科技网格微点阵纹理 (Subtle Grid Texture)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let gx = 30; gx < width - 30; gx += 36) {
      for (let gy = 30; gy < height - 30; gy += 36) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }

    // 3. 柔和环境氛围光晕 (Glow Orbs)
    const g1 = ctx.createRadialGradient(620, 110, 10, 620, 110, 320);
    g1.addColorStop(0, curTheme.glow1);
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(620, 110, 320, 0, Math.PI * 2);
    ctx.fill();

    const g2 = ctx.createRadialGradient(90, 760, 10, 90, 760, 340);
    g2.addColorStop(0, curTheme.glow2);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(90, 760, 340, 0, Math.PI * 2);
    ctx.fill();

    // 外框琉璃高光描边
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 3;
    roundRect(0, 0, width, height, 28);
    ctx.stroke();

    // 4. 头部品牌徽标与日期
    ctx.fillStyle = curTheme.badgeBg;
    roundRect(40, 40, 270, 32, 16);
    ctx.fill();
    ctx.strokeStyle = curTheme.badgeBorder;
    ctx.lineWidth = 1;
    roundRect(40, 40, 270, 32, 16);
    ctx.stroke();

    ctx.fillStyle = curTheme.badgeText;
    ctx.font = `bold 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText('🎓 网站使用时长统计器 · 博士科研版', 52, 61);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 30px ${FONT_FAMILY}`;
    ctx.fillText('科研研读与时间专注战报', 40, 114);

    const periodMap = { today: '今日', yesterday: '昨日', week: '近7天', month: '近30天', all: '全周期' };
    const periodName = periodMap[activePeriod] || '统计';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `13px ${FONT_FAMILY}`;
    const nowStr = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' });
    ctx.fillText(`${nowStr}  •  周期: ${periodName}  •  荣誉段位: ${honorBadge}`, 40, 142);

    // 5. 核心四格指标 Grid (2x2)
    const metrics = [
      { label: '总体研读时长', val: this.formatDuration(totalMs), sub: '持续专注监测', color: '#ff6b4a', icon: '⏱️' },
      { label: '学术科研投入', val: this.formatDuration(academicMs), sub: `占比 ${acadRatio}%`, color: curTheme.badgeText, icon: '🎓' },
      { label: '专注指数评分', val: scoreText, sub: scoreRating, color: '#10b981', icon: '🎯' },
      { label: '连续专注打卡', val: `${streak} 天`, sub: '坚持学术攻坚', color: '#f59e0b', icon: '🔥' }
    ];

    const cardW = 320;
    const cardH = 96;
    const coords = [
      { x: 40, y: 170 },
      { x: 390, y: 170 },
      { x: 40, y: 280 },
      { x: 390, y: 280 }
    ];

    metrics.forEach((m, idx) => {
      const { x, y } = coords[idx];
      ctx.fillStyle = curTheme.cardBg;
      roundRect(x, y, cardW, cardH, 16);
      ctx.fill();
      ctx.strokeStyle = curTheme.cardBorder;
      ctx.lineWidth = 1;
      roundRect(x, y, cardW, cardH, 16);
      ctx.stroke();

      ctx.font = '24px sans-serif';
      ctx.fillText(m.icon, x + 16, y + 42);

      ctx.fillStyle = '#94a3b8';
      ctx.font = `12px ${FONT_FAMILY}`;
      ctx.fillText(m.label, x + 54, y + 32);

      ctx.fillStyle = m.color;
      ctx.font = `bold 22px ${FONT_FAMILY}`;
      ctx.fillText(m.val, x + 54, y + 62);

      ctx.fillStyle = '#64748b';
      ctx.font = `11px ${FONT_FAMILY}`;
      ctx.fillText(m.sub, x + 54, y + 81);
    });

    // 6. 核心投入网站 Top 5 卡片
    const listX = 40;
    const listY = 398;
    const listW = 670;
    const listH = 445;

    ctx.fillStyle = curTheme.cardBg;
    roundRect(listX, listY, listW, listH, 18);
    ctx.fill();
    ctx.strokeStyle = curTheme.cardBorder;
    ctx.lineWidth = 1;
    roundRect(listX, listY, listW, listH, 18);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold 16px ${FONT_FAMILY}`;
    ctx.fillText('🏆 核心投入网站 Top 5', listX + 20, listY + 34);

    ctx.fillStyle = '#64748b';
    ctx.font = `12px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText('停留时长 • 访问频次', listX + listW - 20, listY + 34);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(listX + 20, listY + 48);
    ctx.lineTo(listX + listW - 20, listY + 48);
    ctx.stroke();

    const top5 = domainList.slice(0, 5);
    const siteNotes = this.settings.siteNotes || {};
    const catLabels = {
      academic: '🎓科研', work: '💻工作', social: '💬社交', video: '📹视频',
      shopping: '🛍️购物', news: '📰资讯', other: '🌐网页'
    };

    if (top5.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = `italic 14px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText('✨ 暂无当前周期研读记录，开启今日学术专注吧！', listX + listW / 2, listY + 190);
      ctx.textAlign = 'left';
    } else {
      top5.forEach((item, index) => {
        const rowY = listY + 65 + index * 72;
        const rank = index + 1;
        const rankMedals = ['🥇', '🥈', '🥉', '4', '5'];
        const medal = rankMedals[index] || String(rank);

        if (rank <= 3) {
          ctx.font = '18px sans-serif';
          ctx.fillText(medal, listX + 20, rowY + 22);
        } else {
          ctx.fillStyle = '#64748b';
          ctx.font = `bold 14px ${FONT_FAMILY}`;
          ctx.fillText(medal, listX + 24, rowY + 22);
        }

        ctx.fillStyle = '#f8fafc';
        ctx.font = `bold 15px ${FONT_FAMILY}`;
        const dText = item.domain.length > 28 ? item.domain.slice(0, 26) + '...' : item.domain;
        ctx.fillText(dText, listX + 56, rowY + 22);

        const cat = item.category || 'other';
        const catLabel = catLabels[cat] || '网页';
        ctx.fillStyle = cat === 'academic' ? curTheme.badgeText : (cat === 'work' ? '#10b981' : '#64748b');
        ctx.font = `11px ${FONT_FAMILY}`;
        ctx.fillText(catLabel, listX + 56, rowY + 42);

        if (siteNotes[item.domain]) {
          ctx.fillStyle = curTheme.badgeText;
          ctx.font = `11px ${FONT_FAMILY}`;
          const noteStr = `[#${siteNotes[item.domain].slice(0, 20)}]`;
          ctx.fillText(noteStr, listX + 115, rowY + 42);
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = '#38bdf8';
        ctx.font = `bold 15px ${FONT_FAMILY}`;
        ctx.fillText(this.formatDuration(item.timeSpent), listX + listW - 20, rowY + 22);

        ctx.fillStyle = '#64748b';
        ctx.font = `11px ${FONT_FAMILY}`;
        const pctStr = totalMs > 0 ? ((item.timeSpent / totalMs) * 100).toFixed(1) : '0';
        ctx.fillText(`占比 ${pctStr}% • 访问 ${item.visits || 0}次`, listX + listW - 20, rowY + 42);
        ctx.textAlign = 'left';

        const pY = rowY + 54;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        roundRect(listX + 56, pY, listW - 76, 4, 2);
        ctx.fill();

        const fillW = Math.max(4, Math.round(((item.timeSpent / (top5[0].timeSpent || 1))) * (listW - 76)));
        const pGrad = ctx.createLinearGradient(listX + 56, 0, listX + 56 + fillW, 0);
        pGrad.addColorStop(0, curTheme.barStart);
        pGrad.addColorStop(1, curTheme.barEnd);
        ctx.fillStyle = pGrad;
        roundRect(listX + 56, pY, fillW, 4, 2);
        ctx.fill();
      });
    }

    // 7. 科研名言警句激励条 (支持动态切换)
    const quoteObj = this.posterQuotes[this.posterQuoteIndex] || this.posterQuotes[0];
    const quoteY = 865;
    ctx.fillStyle = curTheme.quoteBg;
    roundRect(40, quoteY, 670, 74, 14);
    ctx.fill();
    ctx.strokeStyle = curTheme.quoteBorder;
    ctx.lineWidth = 1;
    roundRect(40, quoteY, 670, 74, 14);
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = `italic 14px ${FONT_FAMILY}`;
    ctx.fillText(quoteObj.text, 64, quoteY + 34);

    ctx.fillStyle = curTheme.quoteText;
    ctx.font = `12px ${FONT_FAMILY}`;
    ctx.fillText(`— ${quoteObj.author}`, 64, quoteY + 56);

    // 8. 底部官方防伪与水印
    const footY = 992;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(40, 960);
    ctx.lineTo(710, 960);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = `12px ${FONT_FAMILY}`;
    ctx.fillText('🔒 100% 本地隐私保障 • 零数据外泄 • 客户端离线生成', 40, footY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `bold 13px ${FONT_FAMILY}`;
    ctx.fillText('Website Timer Pro v2.9.0  ⏱️', 710, footY);
    ctx.textAlign = 'left';
  }

  getFaviconUrl(domain) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
        return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent('https://' + domain)}&size=32`;
      }
    } catch (e) {}
    return '';
  }

  exportMarkdownReport() {
    try {
      const { aggregatedDomains, totalMs } = this.getProcessedPeriodData();
      const domainList = Object.values(aggregatedDomains);

      if (domainList.length === 0) {
        this.showToast('暂无数据可导出为 Markdown 简报', 'error');
        return;
      }

      domainList.sort((a, b) => b.timeSpent - a.timeSpent);

      const periodNames = {
        today: '今日', yesterday: '昨日', week: '近 7 天', month: '近 30 天', all: '全部历史'
      };
      const periodLabel = periodNames[this.currentPeriod] || '统计';

      const catLabels = {
        academic: '🎓 学术科研', work: '💻 工作学习', social: '💬 社交通讯', video: '📹 视频娱乐',
        shopping: '🛍️ 购物消费', news: '📰 新闻资讯', other: '🌐 其他网页'
      };

      const catMs = { academic: 0, work: 0, video: 0, social: 0, shopping: 0, news: 0, other: 0 };
      domainList.forEach(item => {
        Object.entries(item.timeByCategory || { other: item.timeSpent }).forEach(([c, ms]) => {
          if (catMs[c] !== undefined) catMs[c] += ms;
        });
      });

      const academicTime = this.formatDuration(catMs.academic);
      const workTime = this.formatDuration(catMs.work);
      const totalTimeStr = this.formatDuration(totalMs);
      const academicPct = totalMs > 0 ? ((catMs.academic / totalMs) * 100).toFixed(1) : '0';

      let md = `# 🎓 网页浏览与科研专注 ${periodLabel}简报 (${this.getTodayKey()})\n\n`;
      md += `## 📊 总体数据概览\n`;
      md += `- **总浏览时长**：${totalTimeStr}\n`;
      md += `- **🎓 学术科研时长**：${academicTime} (占比 ${academicPct}%)\n`;
      md += `- **💻 工作学习时长**：${workTime}\n`;
      md += `- **连续活跃打卡**：${this.computeStreak()} 天\n\n`;

      md += `## 🏷️ 各分类耗时统计\n`;
      Object.entries(catMs).forEach(([catKey, ms]) => {
        if (ms > 0) {
          const catName = catLabels[catKey] || catKey;
          const pct = totalMs > 0 ? ((ms / totalMs) * 100).toFixed(1) : '0';
          md += `- **${catName}**：${this.formatDuration(ms)} (${pct}%)\n`;
        }
      });
      md += `\n`;

      md += `## 🏆 常用网站 Top 10\n`;
      md += `| 排名 | 域名 | 类别 | 使用时长 | 访问次数 | 课题/科研备注 |\n`;
      md += `| :---: | :--- | :--- | :--- | :---: | :--- |\n`;

      const siteNotes = this.settings.siteNotes || {};
      domainList.slice(0, 10).forEach((item, index) => {
        const catName = catLabels[item.category] || '其他';
        const durationStr = this.formatDuration(item.timeSpent);
        const note = String(siteNotes[item.domain] || '-').replace(/\|/g, '/').replace(/\n/g, ' ');
        md += `| ${index + 1} | \`${item.domain}\` | ${catName} | ${durationStr} | ${item.visits || 0} 次 | ${note} |\n`;
      });

      md += `\n---\n*本简报由 [网站使用时长统计器 - 博士科研版] 自动生成于 ${new Date().toLocaleString('zh-CN')}*\n`;

      this.downloadTextFile(
        `website-timer-phd-report-${this.getTodayKey()}.md`,
        md,
        'text/markdown;charset=utf-8'
      );
      this.showToast('Markdown 简报导出成功！', 'success');
    } catch (e) {
      console.error(e);
      this.showToast('Markdown 导出失败', 'error');
    }
  }

  exportHTMLReport() {
    try {
      const { aggregatedDomains, totalMs } = this.getProcessedPeriodData();
      const domainList = Object.values(aggregatedDomains);

      if (domainList.length === 0) {
        this.showToast('暂无数据可导出为 HTML 报告', 'error');
        return;
      }

      domainList.sort((a, b) => b.timeSpent - a.timeSpent);

      const periodNames = { today: '今日', yesterday: '昨日', week: '近 7 天', month: '近 30 天', all: '全部历史' };
      const periodLabel = periodNames[this.currentPeriod] || '统计';

      const catLabels = {
        academic: '🎓 学术科研', work: '💻 工作学习', social: '💬 社交通讯', video: '📹 视频娱乐',
        shopping: '🛍️ 购物消费', news: '📰 新闻资讯', other: '🌐 其他网页'
      };

      let rows = domainList.map((item, index) => {
        const catName = this.escapeHtml(catLabels[item.category] || '其他');
        const durationStr = this.escapeHtml(this.formatDuration(item.timeSpent));
        const note = this.escapeHtml(this.settings.siteNotes?.[item.domain] || '-');
        return `
          <tr>
            <td>${index + 1}</td>
            <td><strong>${this.escapeHtml(item.domain)}</strong></td>
            <td>${catName}</td>
            <td>${durationStr}</td>
            <td>${item.visits || 0} 次</td>
            <td>${note}</td>
          </tr>
        `;
      }).join('');

      let htmlContent = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>网页使用时长与科研专注 ${periodLabel}报告 - ${this.getTodayKey()}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; padding: 40px; max-width: 900px; margin: 0 auto; line-height: 1.6; }
    h1 { color: #a855f7; border-bottom: 2px solid #334155; padding-bottom: 12px; }
    .card { background: #1e293b; padding: 20px; border-radius: 12px; margin-bottom: 20px; border: 1px solid #334155; box-shadow: 0 4px 12px rgba(0,0,0,0.2); }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { padding: 10px 14px; text-align: left; border-bottom: 1px solid #334155; font-size: 14px; }
    th { background: #334155; color: #a855f7; }
    .footer { font-size: 12px; opacity: 0.6; text-align: center; margin-top: 40px; }
  </style>
</head>
<body>
  <h1>🎓 网页使用时长与科研专注 ${periodLabel}报告</h1>
  <div class="card">
    <h3>📊 总体统计数据 (${this.getTodayKey()})</h3>
    <p>总浏览时长: <strong>${this.formatDuration(totalMs)}</strong></p>
  </div>
  <div class="card">
    <h3>🏆 常用网站列表与科研课题笔记</h3>
    <table>
      <thead>
        <tr><th>#</th><th>域名</th><th>分类</th><th>使用时长</th><th>访问次数</th><th>科研课题笔记</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
  <div class="footer">由 [网站使用时长统计器 - 博士科研版] 自动生成于 ${new Date().toLocaleString('zh-CN')}</div>
</body>
</html>`;

      this.downloadTextFile(
        `website-timer-phd-report-${this.getTodayKey()}.html`,
        htmlContent,
        'text/html;charset=utf-8'
      );
      this.showToast('HTML 精美可视化报告导出成功！', 'success');
    } catch (e) {
      this.showToast('HTML 报告导出失败', 'error');
    }
  }

  async purgeShortVisits() {
    this.showConfirmModal('清理无意义短时间访问', '确定要清理所有停留时间小于 10 秒的偶发网页记录吗？这可以有效提升统计呈现的纯净度。', async () => {
      try {
        const res = await chrome.storage.local.get(null);
        const updates = {};
        let count = 0;

        Object.keys(res).forEach(k => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
            const dayObj = res[k];
            if (dayObj && typeof dayObj === 'object') {
              const cleanObj = {};
              const kept = new Set();
              Object.entries(dayObj).forEach(([domain, data]) => {
                if (domain === '_timeline') return;
                if (data && data.timeSpent >= 10000) {
                  cleanObj[domain] = data;
                  kept.add(domain);
                } else {
                  count++;
                }
              });
              const timeline = Array.isArray(dayObj._timeline) ? dayObj._timeline : [];
              cleanObj._timeline = timeline.filter(event => event && kept.has(event.domain));
              updates[k] = cleanObj;
            }
          }
        });

        await chrome.storage.local.set(updates);
        await this.loadAllData();
        this.showToast(`清理完成！已净化 ${count} 条少于 10 秒的偶发网页记录`, 'success');
      } catch (e) {
        this.showToast('清理短时间记录失败', 'error');
      }
    });
  }

  sanitizeImportedDay(day) {
    if (!day || typeof day !== 'object' || Array.isArray(day)) return null;
    const clean = {};
    Object.entries(day).forEach(([domain, data]) => {
      if (domain === '_timeline') {
        if (Array.isArray(data)) {
          clean._timeline = data
            .filter(event => event && typeof event === 'object' && typeof event.domain === 'string')
            .slice(-400);
        }
        return;
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return;
      const timeSpent = Number(data.timeSpent);
      if (!Number.isFinite(timeSpent) || timeSpent < 0) return;
      const hourly = Array.isArray(data.hourlyUsage)
        ? data.hourlyUsage.slice(0, 24).map(value => Math.max(0, Number(value) || 0))
        : new Array(24).fill(0);
      while (hourly.length < 24) hourly.push(0);
      clean[domain] = {
        ...data,
        timeSpent,
        visits: Math.max(0, Number(data.visits) || 0),
        hourlyUsage: hourly
      };
    });
    return Object.keys(clean).length ? clean : null;
  }

  importJSONData(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
          throw new Error('无效数据格式');
        }

        const existing = await chrome.storage.local.get(null);
        const oldDateKeys = Object.keys(existing).filter(key => /^\d{4}-\d{2}-\d{2}$/.test(key));
        await chrome.storage.local.remove(oldDateKeys.concat(['timer_active_session', 'timer_dynamic_academic_domains']));

        const payload = {};
        Object.entries(imported).forEach(([key, value]) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
            const day = this.sanitizeImportedDay(value);
            if (day) payload[key] = day;
          }
        });
        if (imported.timer_settings && typeof imported.timer_settings === 'object' && !Array.isArray(imported.timer_settings)) {
          payload.timer_settings = imported.timer_settings;
        }
        if (imported.pomodoro_state && typeof imported.pomodoro_state === 'object') {
          payload.pomodoro_state = imported.pomodoro_state;
        }
        if (Array.isArray(imported.timer_dynamic_academic_domains)) {
          payload.timer_dynamic_academic_domains = imported.timer_dynamic_academic_domains.filter(item => typeof item === 'string');
        }
        if (typeof imported.timer_last_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(imported.timer_last_date)) {
          payload.timer_last_date = imported.timer_last_date;
        }
        if (!Object.keys(payload).length) throw new Error('没有可恢复的记录');

        await chrome.storage.local.set(payload);
        await this.loadSettings();
        await this.loadAllData();
        this.showToast('备份数据恢复成功！', 'success');
      } catch (err) {
        this.showToast('导入失败：文件不是可识别的计时备份', 'error');
      } finally {
        event.target.value = '';
      }
    };
    reader.readAsText(file);
  }

  async resetTodayData() {
    const today = this.getTodayKey();
    await chrome.storage.local.remove([today]);
    await this.loadAllData();
    this.showToast('今日浏览数据已重置', 'success');
  }

  async clearAllHistoryData() {
    try {
      await chrome.runtime.sendMessage({ type: 'TRACKER_RESET' });
    } catch (e) {}
    await chrome.storage.local.clear();
    this.dynamicAcademicDomains = new Set();
    await this.loadSettings();
    await this.loadAllData();
    this.showToast('所有数据已重置', 'success');
  }

  showConfirmModal(title, msg, onConfirm) {
    this.elements.modalTitle.textContent = title;
    this.elements.modalMessage.textContent = msg;
    this.elements.modalOverlay.style.display = 'flex';

    const closeModal = () => {
      this.elements.modalOverlay.style.display = 'none';
      this.elements.modalConfirmBtn.onclick = null;
      this.elements.modalCancelBtn.onclick = null;
      this.elements.modalOverlay.onclick = null;
    };

    this.elements.modalConfirmBtn.onclick = () => {
      closeModal();
      onConfirm();
    };

    this.elements.modalCancelBtn.onclick = closeModal;
    this.elements.modalOverlay.onclick = (e) => {
      if (e.target === this.elements.modalOverlay) {
        closeModal();
      }
    };
  }

  showToast(msg, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = msg;
    this.elements.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 2500);
  }

  updateCurrentDateDisplay() {
    const now = new Date();
    const dateStr = now.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
    let periodLabel = '今日';
    if (this.currentPeriod === 'custom' && this.customInspectDate) {
      periodLabel = `单日下钻 (${this.customInspectDate})`;
    } else if (this.currentPeriod === 'yesterday') periodLabel = `昨日 (${this.getDateKeyOffset(1)})`;
    else if (this.currentPeriod === 'week') periodLabel = '近 7 天';
    else if (this.currentPeriod === 'month') periodLabel = '近 30 天';
    else if (this.currentPeriod === 'all') periodLabel = '全部历史';

    this.elements.currentDateDisplay.textContent = `${dateStr} • 【${periodLabel}】`;
  }

  updateLastUpdateTime() {
    const now = new Date();
    this.elements.lastUpdateTime.textContent = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  }

  startAutoRefresh() {
    this.lastCheckedDate = this.getTodayKey();
    setInterval(() => {
      const today = this.getTodayKey();
      if (this.lastCheckedDate !== today) {
        this.lastCheckedDate = today;
        this.updateCurrentDateDisplay();
        this.loadAllData();
      }
    }, 30000);
  }

  paintTrackerBadge(text, title, tone) {
    const badge = this.elements.trackerStatusBadge;
    if (!badge) return;
    const colors = {
      live: ['rgba(16, 185, 129, 0.14)', '#10b981'],
      idle: ['rgba(245, 158, 11, 0.15)', '#f59e0b'],
      paused: ['rgba(100, 116, 139, 0.16)', '#64748b']
    };
    const [background, color] = colors[tone] || colors.idle;
    badge.innerHTML = text;
    badge.style.background = background;
    badge.style.color = color;
    badge.title = title;
  }

  rememberPending(ms, domain) {
    const pendingMs = Math.max(0, Number(ms) || 0);
    const pendingDomain = pendingMs > 0 ? (domain || null) : null;
    const changed = pendingMs !== this.pendingMs || pendingDomain !== this.pendingDomain;
    this.pendingMs = pendingMs;
    this.pendingDomain = pendingDomain;
    if (changed && this.rawData) this.renderStatsTab();
  }

  updateTrackerStatusBadge() {
    if (!this.elements.trackerStatusBadge) return;
    if (this.settings && this.settings.isPaused) {
      this.paintTrackerBadge('<span>暂停</span>', '计时已暂停，这段时间不会写入统计', 'paused');
      this.rememberPending(0, null);
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'GET_TRACKER_STATUS' }, (res) => {
        if (chrome.runtime.lastError || !res || !res.success) {
          this.paintTrackerBadge('<span class="status-dot"></span><span>等待后台</span>', '后台暂时没有响应，稍后会自动恢复', 'idle');
          return;
        }
        if (res.isPaused) {
          this.paintTrackerBadge('<span>暂停</span>', '计时已暂停，这段时间不会写入统计', 'paused');
          this.rememberPending(0, null);
          return;
        }
        this.rememberPending(res.pendingMs, res.activeDomain);
        if (res.isUserActive) {
          const domain = res.activeDomain ? `<span class="status-domain">${this.escapeHtml(res.activeDomain)}</span>` : '';
          this.paintTrackerBadge(`<span class="status-dot"></span><span>监测中</span>${domain}`, `正在记录 ${res.activeDomain || '当前前台页面'}`, 'live');
        } else {
          this.paintTrackerBadge('<span>待机</span>', '当前窗口不在前台，或页面不可见，计时已暂停', 'idle');
        }
      });
    } catch (e) {
      this.paintTrackerBadge('<span>待机</span>', '当前无法读取监测状态', 'idle');
    }
  }

  renderDetailTimeline(domain) {
    const listContainer = this.elements.detailTimelineList || document.getElementById('detailTimelineList');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    const todayKey = this.getTodayKey();
    const { dates } = this.getProcessedPeriodData();
    let domainEvents = [];

    dates.forEach(dKey => {
      const dayData = this.rawData[dKey] || {};
      const timeline = dayData._timeline || [];
      const evts = timeline.filter(item => item && item.domain === domain).map(item => ({ ...item, dateKey: dKey }));
      domainEvents = domainEvents.concat(evts);
    });

    if (domainEvents.length === 0) {
      listContainer.innerHTML = '<div style="color: var(--text-muted); font-style: italic; text-align: center; padding: 6px 0;">该周期暂无会话细节片段时间线</div>';
      return;
    }

    // 按时间戳倒序排列
    domainEvents.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    domainEvents.slice(0, 30).forEach(evt => {
      let rawUrl = evt.url || evt.domain || domain;
      if (rawUrl && !rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
        rawUrl = 'https://' + rawUrl;
      }
      const safeUrl = this.escapeHtml(rawUrl);

      const itemEl = document.createElement('a');
      itemEl.className = 'detail-timeline-item-clickable';
      itemEl.href = safeUrl;
      itemEl.target = '_blank';
      itemEl.rel = 'noopener noreferrer';
      itemEl.title = `点击跳转至网页：${safeUrl}`;
      itemEl.style.cssText = `
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 5px 8px;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 4px;
        gap: 8px;
        text-decoration: none;
        cursor: pointer;
        transition: all 0.2s ease;
      `;

      const titleSpan = document.createElement('span');
      titleSpan.className = 'truncate';
      titleSpan.style.flex = '1';
      titleSpan.style.color = 'var(--text-main)';
      titleSpan.style.fontSize = '11px';
      titleSpan.title = evt.title || domain;

      const datePrefix = (evt.dateKey && evt.dateKey !== todayKey) ? `[${evt.dateKey.slice(5)}] ` : '';
      titleSpan.innerHTML = `${datePrefix}${this.escapeHtml(evt.time || '')} - ${this.escapeHtml(evt.title || domain)} <span style="font-size:10px; opacity:0.6;">↗</span>`;

      const durationSpan = document.createElement('span');
      durationSpan.style.color = 'var(--primary)';
      durationSpan.style.fontWeight = '600';
      durationSpan.style.whiteSpace = 'nowrap';
      durationSpan.style.fontSize = '11px';
      durationSpan.textContent = this.formatDuration(evt.durationMs || 0);

      itemEl.appendChild(titleSpan);
      itemEl.appendChild(durationSpan);
      listContainer.appendChild(itemEl);
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.popupManager = new PopupManager();
});