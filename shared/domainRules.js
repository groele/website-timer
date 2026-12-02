// 域名分类、注册域合并与黑名单匹配。后台与弹窗共用，避免两套名单分叉。
(function (root) {
  const ACADEMIC_PUBLISHERS = [
    'nature.com', 'science.org', 'sciencemag.org', 'cell.com', 'thelancet.com', 'nejm.org',
    'jamanetwork.com', 'bmj.com', 'pnas.org', 'plos.org', 'elifesciences.org', 'biomedcentral.com',
    'sciencedirect.com', 'elsevier.com', 'springer.com', 'springeropen.com', 'link.springer.com',
    'wiley.com', 'onlinelibrary.wiley.com', 'oup.com', 'academic.oup.com', 'cambridge.org',
    'tandfonline.com', 'sagepub.com', 'emerald.com', 'degruyter.com', 'brill.com', 'karger.com',
    'liebertpub.com', 'worldscientific.com', 'thieme-connect.com', 'thieme.com', 'portlandpress.com',
    'edpsciences.org', 'mdpi.com', 'frontiersin.org', 'hindawi.com', 'benthamscience.com',
    'royalsocietypublishing.org', 'annualreviews.org',
    'ieee.org', 'ieeexplore.ieee.org', 'acm.org', 'dl.acm.org', 'iop.org', 'iopscience.iop.org',
    'aps.org', 'journals.aps.org', 'acs.org', 'pubs.acs.org', 'rsc.org', 'pubs.rsc.org',
    'aip.org', 'pubs.aip.org', 'siam.org', 'ams.org', 'opticaopen.org',
    'arxiv.org', 'ar5iv.labs.arxiv.org', 'biorxiv.org', 'medrxiv.org', 'chemrxiv.org', 'ssrn.com',
    'osf.io', 'researchsquare.com', 'techrxiv.org', 'preprints.org', 'zenodo.org', 'figshare.com',
    'datadryad.org', 'hal.science', 'archives-ouvertes.fr', 'philarchive.org', 'socarxiv.org', 'lingbuzz.net',
    'scholar.google.com', 'scholar.google.cn', 'ncbi.nlm.nih.gov', 'pubmed.gov', 'europepmc.org',
    'semanticscholar.org', 'webofscience.com', 'clarivate.com', 'scopus.com', 'dimensions.ai',
    'crossref.org', 'doaj.org', 'dblp.org', 'openalex.org', 'lens.org', 'scite.ai', 'connectedpapers.com',
    'researchrabbit.ai', 'researchrabbitapp.com', 'litmaps.com', 'consensus.app', 'elicit.org', 'elicit.com',
    'scispace.com', 'typeset.io', 'undermind.ai', 'researchgate.net', 'academia.edu', 'jstor.org',
    'muse.jhu.edu', 'openreview.net', 'arxiv-vanity.com',
    'cnki.net', 'cnki.com.cn', 'wanfangdata.com.cn', 'wanfangdata.com', 'cqvip.com', 'cqvip.net',
    'chaoxing.com', 'duxiu.com', 'cas.cn', 'cas.ac.cn', 'nstl.gov.cn', 'sciencenet.cn', 'cspm.com.cn',
    'cssci.nju.edu.cn', 'xueshu.baidu.com',
    'neurips.cc', 'icml.cc', 'iclr.cc', 'cvpr.thecvf.com', 'aclweb.org', 'usenix.org', 'distill.pub',
    'paperswithcode.com',
    'overleaf.com', 'zotero.org', 'mendeley.com', 'mathpix.com', 'wolframalpha.com', 'chatpdf.com',
    'notebooklm.google.com'
  ];

  const WORK_DOMAINS = [
    'github.com', 'stackoverflow.com', 'gitee.com', 'v2ex.com', 'juejin.cn',
    'csdn.net', 'cnblogs.com', 'gitlab.com', 'notion.so', 'feishu.cn',
    'dingtalk.com', 'docs.qq.com', 'yuque.com', 'segmentfault.com', 'leetcode.cn',
    'leetcode.com', 'w3schools.com', 'w3school.com.cn', 'developer.mozilla.org', 'figma.com', 'npmjs.com',
    'github.io', 'gitee.io', 'replicate.com', 'modal.com', 'kaggle.com', 'replit.com', 'codepen.io',
    'huggingface.co', 'wandb.ai',
    'deepl.com', 'quillbot.com', 'grammarly.com',
    'chatgpt.com', 'openai.com', 'claude.ai', 'anthropic.com', 'deepseek.com', 'kimi.ai', 'moonshot.cn',
    'perplexity.ai', 'poe.com', 'groq.com', 'openrouter.ai', 'doubao.com', 'yuanbao.tencent.com'
  ];

  const SOCIAL_DOMAINS = [
    'weibo.com', 'twitter.com', 'x.com', 'facebook.com', 'instagram.com',
    'linkedin.com', 'reddit.com', 'tieba.baidu.com', 'douban.com', 'xiaohongshu.com',
    'qq.com', 'weixin.qq.com', 'threads.net', 'discord.com'
  ];

  const VIDEO_DOMAINS = [
    'youtube.com', 'bilibili.com', 'netflix.com', 'iqiyi.com', 'v.qq.com',
    'youku.com', 'tiktok.com', 'douyin.com', 'twitch.tv', 'kuaishou.com',
    'mgtv.com', 'acfun.cn'
  ];

  const SHOPPING_DOMAINS = [
    'taobao.com', 'jd.com', 'tmall.com', 'pinduoduo.com', 'amazon.com',
    'vip.com', 'suning.com', 'xianyu.com', 'ebay.com'
  ];

  const NEWS_DOMAINS = [
    'zhihu.com', 'news.qq.com', 'toutiao.com', '163.com', 'sina.com.cn',
    'hupu.com', 'sspai.com', '36kr.com', 'ithome.com', 'solidot.org',
    'bbc.com', 'cnn.com', 'wsj.com'
  ];

  const CATEGORY_LISTS = {
    academic: ACADEMIC_PUBLISHERS,
    work: WORK_DOMAINS,
    social: SOCIAL_DOMAINS,
    video: VIDEO_DOMAINS,
    shopping: SHOPPING_DOMAINS,
    news: NEWS_DOMAINS
  };

  // 这些后缀本身不是可注册域，合并时必须再保留一层标签。
  const PUBLIC_SUFFIXES = new Set([
    'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn',
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
    'co.jp', 'or.jp', 'ne.jp', 'ac.jp',
    'com.au', 'net.au', 'org.au', 'edu.au',
    'co.kr', 'ac.kr',
    'com.hk', 'edu.hk', 'gov.hk', 'com.tw', 'edu.tw', 'com.sg', 'edu.sg',
    'co.in', 'ac.in', 'res.in', 'ernet.in',
    'com.br', 'com.mx',
    'github.io', 'gitlab.io', 'gitee.io', 'blogspot.com', 'appspot.com',
    'vercel.app', 'netlify.app', 'pages.dev', 'workers.dev'
  ]);

  const KNOWN_SITES = new Set();
  Object.values(CATEGORY_LISTS).forEach((list) => {
    list.forEach((domain) => KNOWN_SITES.add(domain));
  });

  function hostMatches(host, rule) {
    return host === rule || host.endsWith('.' + rule);
  }

  function matchesDomainRule(domain, rule) {
    if (!domain || !rule) return false;
    const host = String(domain).trim().toLowerCase();
    const item = String(rule).trim().toLowerCase();
    if (!host || !item) return false;
    return hostMatches(host, item);
  }

  function isIpHost(host) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
    return host.includes(':');
  }

  function longestKnownSite(host) {
    const parts = host.split('.');
    for (let i = 0; i < parts.length - 1; i++) {
      const candidate = parts.slice(i).join('.');
      if (!KNOWN_SITES.has(candidate)) continue;
      // github.io 这类公共后缀不能把用户站点折成后缀本身。
      if (PUBLIC_SUFFIXES.has(candidate) && candidate !== host) continue;
      return candidate;
    }
    return null;
  }

  function registrableDomain(host) {
    const parts = host.split('.').filter(Boolean);
    if (parts.length <= 2) return host;

    const lastThree = parts.slice(-3).join('.');
    if (PUBLIC_SUFFIXES.has(lastThree) && parts.length >= 4) {
      return parts.slice(-4).join('.');
    }

    const lastTwo = parts.slice(-2).join('.');
    if (PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }

    return lastTwo;
  }

  function firstHttpUrl(text) {
    if (!text || typeof text !== 'string') return null;
    const match = text.match(/https?:\/\/[^"'\\\s<>]+/i);
    return match ? match[0] : null;
  }

  function recoverHttpUrl(raw) {
    if (!raw || typeof raw !== 'string') return raw;
    const fromDecoded = () => {
      try {
        return firstHttpUrl(decodeURIComponent(raw));
      } catch {
        return null;
      }
    };
    try {
      const url = new URL(raw);
      const viewer = url.protocol === 'chrome-extension:' || url.protocol === 'edge:' || url.protocol === 'extension:';
      if (!viewer) return raw;
      for (const key of ['file', 'src', 'url']) {
        const value = url.searchParams.get(key);
        if (value && /^https?:\/\//i.test(value)) return value;
      }
      const query = url.search ? url.search.slice(1) : '';
      let decodedQuery = query;
      try { decodedQuery = decodeURIComponent(query); } catch (e) {}
      if (/^https?:\/\//i.test(decodedQuery)) return decodedQuery;
      return firstHttpUrl(raw) || firstHttpUrl(decodedQuery) || fromDecoded() || raw;
    } catch {
      return fromDecoded() || raw;
    }
  }

  function normalizeHost(url) {
    try {
      if (!url || typeof url !== 'string') return null;
      const urlObj = new URL(url);
      const ignoredProtocols = ['chrome:', 'chrome-extension:', 'edge:', 'about:', 'file:', 'data:', 'blob:', 'javascript:', 'view-source:', 'brave:', 'opera:'];
      if (ignoredProtocols.includes(urlObj.protocol)) return null;
      const host = (urlObj.hostname || '').replace(/^www\./, '').trim().toLowerCase();
      return host || null;
    } catch {
      return null;
    }
  }

  function collapseHost(host, grouping) {
    if (!host) return null;
    if (isIpHost(host) || !grouping) return host;
    return longestKnownSite(host) || registrableDomain(host);
  }

  function isBuiltInAcademic(domain) {
    if (!domain) return false;
    const d = domain.toLowerCase();
    if (
      /(\.edu|\.ac)(\.[a-z]{2,3})?$/i.test(d) ||
      /\.(cas|cstnet)\.cn$/i.test(d) ||
      /\.res\.in$/i.test(d) ||
      /^(uni-|univ-)/i.test(d)
    ) {
      return true;
    }
    return ACADEMIC_PUBLISHERS.some((rule) => hostMatches(d, rule));
  }

  function classifyBuiltIn(domain) {
    if (!domain) return 'other';
    const d = domain.toLowerCase();
    if (isBuiltInAcademic(d)) return 'academic';
    let best = null;
    let bestLength = -1;
    for (const [category, list] of Object.entries(CATEGORY_LISTS)) {
      if (category === 'academic') continue;
      list.forEach((rule) => {
        if (hostMatches(d, rule) && rule.length > bestLength) {
          best = category;
          bestLength = rule.length;
        }
      });
    }
    return best || 'other';
  }

  // 手动分类优先。内置名单次之，动态学术标记只补充名单之外的独立期刊。
  function classifyDomain(domain, options = {}) {
    if (!domain) return 'other';
    const d = domain.toLowerCase();
    const custom = options.customCategories || {};
    if (custom[d]) return custom[d];
    const builtin = classifyBuiltIn(d);
    if (builtin !== 'other') return builtin;
    const dynamic = options.dynamicAcademicDomains;
    if (dynamic && typeof dynamic.has === 'function' && dynamic.has(d)) return 'academic';
    return 'other';
  }

  root.DomainRules = {
    ACADEMIC_PUBLISHERS,
    CATEGORY_LISTS,
    KNOWN_SITES,
    matchesDomainRule,
    isIpHost,
    recoverHttpUrl,
    normalizeHost,
    collapseHost,
    registrableDomain,
    isBuiltInAcademic,
    classifyBuiltIn,
    classifyDomain
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
