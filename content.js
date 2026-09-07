// 页面活动状态检测与网页内提醒 Banner 脚本 (升级版)

class PageActivityDetector {
  constructor() {
    this.lastActivityTime = Date.now();
    this.isPageVisible = !document.hidden;
    this.activityEvents = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];
    this.setupEventListeners();
    this.startActivityReporting();
    this.listenForBannerMessages();
  }

  setupEventListeners() {
    document.addEventListener('visibilitychange', () => {
      this.isPageVisible = !document.hidden;
      this.reportActivity();
    }, { passive: true });

    this.activityEvents.forEach(eventType => {
      document.addEventListener(eventType, () => {
        this.handleUserActivity();
      }, { passive: true, capture: true });
    });

    window.addEventListener('focus', () => {
      this.handleUserActivity();
    });

    window.addEventListener('blur', () => {
      this.reportActivity();
    });
  }

  handleUserActivity() {
    if (this.isPageVisible) {
      this.lastActivityTime = Date.now();
    }
  }

  checkIsAcademicPage() {
    try {
      // 1. 国际主流学术期刊与出版平台元数据标准 (Highwire Press, Dublin Core, PRISM)
      const hasCitationMeta = !!document.querySelector(
        'meta[name^="citation_"], meta[name^="dc."], meta[name^="prism."], meta[property^="og:type"][content="article"]'
      );
      if (hasCitationMeta) return true;

      // 2. 国际标准数字对象唯一标识符 (DOI 链接或属性)
      const hasDoi = !!document.querySelector('a[href*="doi.org/10."], [data-doi], meta[name="doi"]');
      if (hasDoi) return true;

      // 3. 科技论文数学公式排版渲染引擎 (ArXiv, 数理及计算机期刊论文)
      if (window.MathJax || window.katex) return true;

      return false;
    } catch {
      return false;
    }
  }

  reportActivity() {
    const now = Date.now();
    const timeSinceLastActivity = now - this.lastActivityTime;
    // 30 秒内有鼠标/键盘/滚轮/点击操作且页面在前台可视，才判定为真实活跃操作
    const isActivelyUsing = this.isPageVisible && (timeSinceLastActivity < 30000);

    try {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) {
        return;
      }
      chrome.runtime.sendMessage({
        type: 'PAGE_ACTIVITY_STATUS',
        data: {
          isActive: isActivelyUsing,
          isVisible: this.isPageVisible,
          lastActivity: this.lastActivityTime,
          url: window.location.href,
          title: document.title,
          isAcademic: this.checkIsAcademicPage()
        }
      }).catch(() => {});
    } catch (error) {}
  }

  startActivityReporting() {
    // 启动即刻初次上报当前页面状态
    this.reportActivity();

    setInterval(() => {
      this.reportActivity();
    }, 5000);

    if (document.readyState === 'complete') {
      this.reportActivity();
    } else {
      window.addEventListener('load', () => {
        this.reportActivity();
      });
      document.addEventListener('DOMContentLoaded', () => {
        this.reportActivity();
      });
    }
  }

  // 监听来自 Background Script 的限额提醒 Banner 消息
  listenForBannerMessages() {
    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === 'SHOW_LIMIT_BANNER') {
        this.showInPageBanner(message);
      }
    });
  }

  // 在网页顶部优雅注入温柔提醒 Banner (采用 Shadow DOM 确保100%样式隔离)
  showInPageBanner({ domain, currentMins, limitMins, percent }) {
    if (document.getElementById('website-timer-banner-host')) return;

    const host = document.createElement('div');
    host.id = 'website-timer-banner-host';
    host.style.cssText = 'all: initial !important; position: fixed !important; top: 0 !important; left: 0 !important; right: 0 !important; z-index: 2147483647 !important; pointer-events: auto !important;';

    const shadow = host.attachShadow({ mode: 'open' });

    const isFull = percent >= 100;
    const bgGradient = isFull ? 
      'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)' : 
      'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)';

    const icon = isFull ? '🛑' : '⚠️';
    const text = isFull ?
      `【时长限制】您在 ${domain} 的每日额度 (${limitMins}分钟) 已用尽！请注意休息。` :
      `【时长提醒】您在 ${domain} 已使用 ${currentMins} / ${limitMins} 分钟 (${percent}%)。`;

    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
        }
        @keyframes wtSlideDown {
          from { transform: translateY(-100%); }
          to { transform: translateY(0); }
        }
        .wt-banner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          height: 40px;
          padding: 0 16px;
          background: ${bgGradient};
          color: #ffffff;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
          font-size: 13px;
          font-weight: 600;
          box-shadow: 0 4px 14px rgba(0,0,0,0.18);
          animation: wtSlideDown 0.35s ease-out;
          box-sizing: border-box;
        }
        .wt-content {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .wt-icon {
          font-size: 16px;
          flex-shrink: 0;
        }
        .wt-text {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .wt-close-btn {
          background: transparent;
          border: none;
          color: #ffffff;
          font-size: 16px;
          cursor: pointer;
          padding: 4px 8px;
          opacity: 0.85;
          transition: opacity 0.2s, transform 0.2s;
          flex-shrink: 0;
          outline: none;
        }
        .wt-close-btn:hover {
          opacity: 1;
          transform: scale(1.15);
        }
      </style>
      <div class="wt-banner">
        <div class="wt-content">
          <span class="wt-icon">${icon}</span>
          <span class="wt-text">${text}</span>
        </div>
        <button class="wt-close-btn" aria-label="关闭提醒">✕</button>
      </div>
    `;

    const mountTarget = document.body || document.documentElement;
    if (mountTarget) {
      mountTarget.appendChild(host);
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        (document.body || document.documentElement).appendChild(host);
      });
    }

    const closeBtn = shadow.querySelector('.wt-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => host.remove());
    }

    // 8 秒后自动优雅收起
    setTimeout(() => {
      if (host.parentNode) {
        host.remove();
      }
    }, 8000);
  }
}

if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
  new PageActivityDetector();
}