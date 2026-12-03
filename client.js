/**
 * Deep research browser half.
 *
 * Registers a root-scoped "Deep research" main panel and its sidebar entry.
 * The panel is a conversation-style launcher shaped like the harness's own
 * new-session screen: a centered hero, one composer card, suggestion chips,
 * and a history of earlier research threads. Starting a run creates a real
 * session, pins its title to `Deep research: …`, submits the brief, and opens
 * that session.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-deep-research',
  factory(require) {
    const React = require('react')
    const { useState, useMemo, useRef, useEffect } = React

    const NS = 'deep-research'
    const PANEL_ID = 'deep-research'
    const DEPTHS = ['quick', 'standard', 'deep']

    const EN = {
      panel: 'Deep research',
      newResearch: 'New research',
      heroTitle: 'What should we research?',
      heroSubtitle: 'Ask a question. Deep research plans the angles, reads across the web, and writes a report with linked citations.',
      heroPlaceholder: 'Ask a research question…',
      topicLabel: 'Research topic',
      focusChip: 'Focus',
      focusLabel: 'Focus (optional)',
      focusPlaceholder: 'Questions to answer, constraints, or sources to prioritize',
      focusLine: 'Focus and constraints: {focus}',
      depthLabel: 'Research depth',
      'depth.quick': 'Quick',
      'depth.standard': 'Standard',
      'depth.deep': 'Deep',
      'depthMeta.quick': '3–5 min · 8 sources',
      'depthMeta.standard': '8–12 min · 15 sources',
      'depthMeta.deep': '15–25 min · 25 sources',
      workspaceLabel: 'Workspace',
      defaultWorkspace: 'Default workspace',
      start: 'Start research',
      starting: 'Starting research…',
      errorPrefix: 'Could not start the research: {message}',
      recentTitle: 'Recent research',
      recentOpen: 'Open research session: {title}',
      recentRunning: 'Running',
      examplesLabel: 'Example research questions',
      example1: 'Is the solid-state battery timeline credible?',
      example2: 'How are AI coding agents changing engineering teams?',
      example3: 'GLP-1 drugs beyond weight loss: what does the evidence say?',
      sessionTitlePrefix: 'Deep research: ',
      brief: `Deep research: {topic}

Depth: {depth}.

{focusLine}Run the full deep-research protocol and save the finished report:
1. Call research_start with this topic and depth.
2. Plan distinct angles, then call research_gather for each round. Read every dossier and choose the next queries from the gaps. Aim for the depth's source target.
3. Cross-check the most important claims against a second independent source; prefer primary sources. Do not invent sources, quotes, dates, or numbers.
4. Write the complete report in the language of the topic above and call research_save. Cite every factual claim with [S#].
5. Call the present tool with the saved report path when that tool is available, then finish with a short summary of key findings, caveats, and the report path.`,
    }

    const ZH = {
      panel: '深度研究',
      newResearch: '新建研究',
      heroTitle: '想研究什么？',
      heroSubtitle: '提出一个问题。深度研究会自动规划角度、阅读网络资料，并写出带引用链接的报告。',
      heroPlaceholder: '输入一个研究问题…',
      topicLabel: '研究主题',
      focusChip: '重点',
      focusLabel: '重点（可选）',
      focusPlaceholder: '必须回答的问题、约束条件，或希望优先使用的来源',
      focusLine: '重点与约束：{focus}',
      depthLabel: '研究深度',
      'depth.quick': '快速',
      'depth.standard': '标准',
      'depth.deep': '深入',
      'depthMeta.quick': '3–5 分钟 · 8 个来源',
      'depthMeta.standard': '8–12 分钟 · 15 个来源',
      'depthMeta.deep': '15–25 分钟 · 25 个来源',
      workspaceLabel: '工作区',
      defaultWorkspace: '默认工作区',
      start: '开始研究',
      starting: '正在启动研究…',
      errorPrefix: '无法启动研究：{message}',
      recentTitle: '最近的研究',
      recentOpen: '打开研究会话：{title}',
      recentRunning: '进行中',
      examplesLabel: '示例研究问题',
      example1: '固态电池的时间表可信吗？',
      example2: 'AI 编程代理如何改变工程团队？',
      example3: 'GLP-1 药物减重之外的证据如何？',
      sessionTitlePrefix: '深度研究：',
      brief: `深度研究：{topic}

深度：{depth}。

{focusLine}执行完整的深度研究流程，并保存最终报告：
1. 调用 research_start，传入该主题与深度。
2. 规划不同角度的检索，然后为每一轮调用 research_gather。阅读每轮材料，根据缺口选择下一轮查询，尽量达到该深度的来源目标。
3. 对关键结论用第二个独立来源交叉验证，优先采用一手来源。不得编造来源、引文、日期或数字。
4. 用主题所使用的语言撰写完整报告，并调用 research_save 保存；每个事实性论断都用 [S#] 标注引用。
5. 若 present 工具可用，把报告路径交给它展示，然后给出简短总结：关键发现、局限与报告路径。`,
    }

    const CSS = `
.dr-page{height:100%;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);}
.dr-topbar{flex:none;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:50px;padding:10px 22px;}
.dr-brand{display:inline-flex;align-items:center;gap:8px;min-width:0;font-size:13px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-secondary);}
.dr-brand-icon{display:inline-flex;color:var(--dsw-alias-brand-primary,#3b5bdb);}
.dr-brand-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.dr-new{display:inline-flex;align-items:center;gap:6px;flex:none;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;cursor:pointer;}
.dr-new:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dr-new:disabled{opacity:.5;cursor:default;}
.dr-body{flex:1;min-height:0;overflow-y:auto;scrollbar-gutter:stable;}
.dr-wrap{box-sizing:border-box;width:min(calc(100% - 32px),952px);margin:0 auto;padding:0 0 64px;display:flex;flex-direction:column;}
.dr-hero{display:flex;flex-direction:column;align-items:center;gap:10px;padding:clamp(40px,12vh,120px) 16px 0;text-align:center;}
.dr-hero-headline{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;font-size:26px;line-height:32px;font-weight:500;color:var(--dsw-alias-label-primary);}
.dr-hero-mark{display:inline-flex;flex:none;align-items:center;justify-content:center;color:var(--dsw-alias-label-primary);}
.dr-hero-title-text{margin:0;font:inherit;}
.dr-hero-sub{margin:0;max-width:58ch;font-size:14px;line-height:22px;color:var(--dsw-alias-label-secondary);}
.dr-compose{display:flex;flex-direction:column;gap:8px;margin-top:18px;min-width:0;}
.dr-setup{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;row-gap:4px;min-width:0;padding:0 8px;min-height:28px;}
.dr-workspace{display:inline-flex;flex:0 1 auto;align-items:center;gap:4px;min-width:0;max-width:min(100%,360px);border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-primary);}
.dr-workspace:hover{background:var(--dsw-alias-interactive-bg-hover);}
.dr-workspace-icon{flex:none;color:var(--dsw-alias-label-secondary);}
.dr-workspace-label{overflow:hidden;padding:0 8px 0 2px;font-size:13px;line-height:28px;color:var(--dsw-alias-label-secondary);text-overflow:ellipsis;white-space:nowrap;}
.dr-workspace-select{max-width:260px;}
.dr-depth{display:flex;align-items:center;gap:2px;flex:none;min-width:0;margin-left:auto;}
.dr-depth-chip{height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer;}
.dr-depth-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dr-depth-chip[aria-checked='true']{background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover));color:var(--dsw-alias-label-primary);}
.dr-depth-chip:disabled{opacity:.5;cursor:default;}
.dr-select{box-sizing:border-box;height:28px;padding:0 20px 0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);outline:none;background-color:transparent;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 4px center;background-size:12px 12px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer;appearance:none;}
.dr-select:hover:not(:disabled){background-color:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dr-select:disabled{opacity:.5;cursor:default;}
.dr-card{box-sizing:border-box;position:relative;display:flex;flex-direction:column;width:100%;min-width:0;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-panel,22px);background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-soft,0 1px 2px rgba(0,0,0,.05));}
.dr-textarea{box-sizing:border-box;display:block;width:100%;min-height:52px;max-height:220px;resize:none;overflow-y:auto;padding:12px 16px 4px;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:24px;caret-color:var(--dsw-alias-state-business-primary);}
.dr-textarea::placeholder{color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary));}
.dr-textarea:disabled{color:var(--dsw-alias-label-tertiary);cursor:default;}
.dr-focus-row{display:flex;margin:0 8px;padding:8px 8px 2px;border-top:0.5px solid var(--dsw-alias-border-l2);}
.dr-focus-input{box-sizing:border-box;width:100%;padding:2px 0;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;}
.dr-focus-input::placeholder{color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary));}
.dr-focus-input:disabled{cursor:default;}
.dr-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;min-width:0;padding:2px 8px 8px;}
.dr-toolbar-left,.dr-toolbar-right{display:flex;align-items:center;min-width:0;}
.dr-toolbar-left{gap:4px;}
.dr-toolbar-right{flex:none;margin-left:auto;gap:8px;}
.dr-focus-chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;cursor:pointer;}
.dr-focus-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dr-focus-chip[aria-pressed='true']{background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover));color:var(--dsw-alias-label-primary);}
.dr-focus-chip:disabled{opacity:.5;cursor:default;}
.dr-send{display:grid;place-items:center;flex:none;width:34px;height:34px;border:0;border-radius:999px;background:var(--dsw-alias-button-info-fill,var(--dsw-alias-brand-primary,#3b5bdb));color:var(--dsw-alias-label-on-color,#fff);cursor:pointer;transition:background-color 100ms ease;}
.dr-send:hover:not(:disabled){background:var(--dsw-alias-button-info-hover,var(--dsw-alias-button-primary-hover,#2f4bc0));}
.dr-send:disabled{opacity:.4;cursor:default;}
.dr-spinner{display:block;width:16px;height:16px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:dr-spin 800ms linear infinite;}
@keyframes dr-spin{to{transform:rotate(360deg);}}
@media (prefers-reduced-motion: reduce){.dr-spinner{animation-duration:2400ms;}}
.dr-suggestions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:12px;padding:0 8px;}
.dr-suggestion{max-width:100%;min-height:32px;padding:5px 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;text-align:left;cursor:pointer;}
.dr-suggestion:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dr-suggestion:disabled{opacity:.5;cursor:default;}
.dr-error{margin:0 8px;padding:9px 12px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-error-primary);font-size:13px;line-height:20px;white-space:pre-wrap;}
.dr-recent{margin-top:36px;padding:0 8px;min-width:0;}
.dr-recent-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px;padding:0 2px;}
.dr-recent-title{margin:0;font-size:13px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-secondary);}
.dr-recent-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);}
.dr-thread-list{display:flex;flex-direction:column;gap:2px;padding-top:2px;}
.dr-thread{display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;padding:10px 8px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;}
.dr-thread:hover{background:var(--dsw-alias-interactive-bg-hover);}
.dr-thread-icon{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);}
.dr-thread-body{display:flex;flex:1;min-width:0;flex-direction:column;gap:1px;}
.dr-thread-title{overflow:hidden;font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;}
.dr-thread-meta{display:flex;align-items:center;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);}
.dr-running-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary);}
.dr-running-label{color:var(--dsw-alias-state-success-primary);font-weight:500;}
.dr-thread-arrow{display:inline-flex;flex:none;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary));}
.dr-thread:hover .dr-thread-arrow{color:var(--dsw-alias-label-secondary);}
@media (max-width:760px){
.dr-topbar{padding:10px 14px;}
.dr-wrap{width:calc(100% - 24px);padding-bottom:48px;}
.dr-hero{padding:28px 4px 0;}
.dr-hero-headline{font-size:23px;line-height:30px;}
.dr-setup{padding:0 4px;}
.dr-error{margin:0 4px;}
.dr-recent{padding:0 4px;margin-top:28px;}
.dr-depth-chip{padding:0 8px;}
}
@media (max-width:520px){
.dr-new span{display:none;}
.dr-new{padding:0 8px;}
.dr-depth-chip{font-size:12.5px;padding:0 7px;}
.dr-workspace-select{max-width:200px;}
}
@media (pointer: coarse){
.dr-textarea,.dr-focus-input{font-size:16px;}
}
`

    /** Sidebar glyph, drawn inline so it inherits the row's foreground. */
    function PanelIcon({ size = 20, active = false }) {
      return React.createElement(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 36 36',
          fill: 'none',
          'aria-hidden': true,
          style: { display: 'block', color: active ? 'var(--dsw-alias-brand-primary, #3b5bdb)' : 'currentColor' },
        },
        React.createElement('path', {
          d: 'M10.5 4.75h10.4l4.35 4.35V27.1a2.15 2.15 0 0 1-2.15 2.15h-12.6a2.15 2.15 0 0 1-2.15-2.15V6.9a2.15 2.15 0 0 1 2.15-2.15Z',
          fill: 'currentColor', fillOpacity: 0.08, stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
        }),
        React.createElement('path', { d: 'M20.9 4.75v4.35h4.35', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
        React.createElement('path', { d: 'M12.35 11.2h7.3M12.35 14.8h7.3M12.35 18.4h4.3', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', opacity: 0.55 }),
        React.createElement('circle', { cx: 23.15, cy: 23.15, r: 5.6, stroke: 'currentColor', strokeWidth: 1.9 }),
        React.createElement('path', { d: 'm27.2 27.2 3.2 3.2', stroke: 'currentColor', strokeWidth: 2.3, strokeLinecap: 'round' }),
        React.createElement('path', { d: 'M23.15 19.9v3.25l2.5 1.45', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', opacity: 0.7 }),
      )
    }

    /** Small plus glyph for the new-research and focus controls. */
    function IconPlus({ size = 14 }) {
      return React.createElement(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        React.createElement('path', { d: 'M8 2.75v10.5M2.75 8h10.5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
      )
    }

    /** Folder glyph for the workspace chip. */
    function IconFolder({ size = 16 }) {
      return React.createElement(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        React.createElement('path', {
          d: 'M1.75 4.25c0-.83.67-1.5 1.5-1.5h3l1.5 1.5h4.5c.83 0 1.5.67 1.5 1.5v6c0 .83-.67 1.5-1.5 1.5h-9c-.83 0-1.5-.67-1.5-1.5v-7.5Z',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
        }),
      )
    }

    /** Document glyph for one history row. */
    function IconDocument({ size = 16 }) {
      return React.createElement(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        React.createElement('path', {
          d: 'M4 1.75h5l3 3v9.5H4V1.75Z',
          stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
        }),
        React.createElement('path', { d: 'M9 1.75v3h3M6 8h4M6 10.5h4', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }),
      )
    }

    /** Trailing chevron for a history row. */
    function IconChevronRight({ size = 14 }) {
      return React.createElement(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        React.createElement('path', { d: 'm6 3.5 4.5 4.5L6 12.5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    /** Up arrow for the send control. */
    function IconSend({ size = 16 }) {
      return React.createElement(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        React.createElement('path', { d: 'M8 13V3M3.75 7.25 8 3l4.25 4.25', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    /** One depth choice in the compact segmented control. */
    function DepthChip({ value, label, meta, active, disabled, onSelect }) {
      return React.createElement(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': active,
          'aria-label': `${label}, ${meta}`,
          title: meta,
          disabled,
          className: 'dr-depth-chip',
          onClick: () => onSelect(value),
        },
        label,
      )
    }

    /** Strip the stored session-title prefix so a history row reads as a topic. */
    function topicOf(title) {
      const text = String(title ?? '')
      return text.replace(/^Deep research:\s*/i, '').replace(/^深度研究：\s*/, '').trim()
    }

    /** One earlier research session, rendered as a chat-history thread. */
    function ThreadRow({ row, t, onOpen }) {
      const raw = (typeof row.title === 'string' && row.title) || row.displayTitle || row.id
      const title = topicOf(raw) || raw
      const when = row.updatedAt
        ? new Date(row.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : ''
      return React.createElement(
        'button',
        {
          type: 'button',
          className: 'dr-thread',
          onClick: () => onOpen(row.id),
          'aria-label': t('recentOpen', { title }),
        },
        React.createElement('span', { className: 'dr-thread-icon' }, React.createElement(IconDocument, { size: 16 })),
        React.createElement(
          'span',
          { className: 'dr-thread-body' },
          React.createElement('span', { className: 'dr-thread-title' }, title),
          React.createElement(
            'span',
            { className: 'dr-thread-meta' },
            row.running
              ? React.createElement(
                React.Fragment,
                null,
                React.createElement('span', { className: 'dr-running-dot', 'aria-hidden': true }),
                React.createElement('span', { className: 'dr-running-label' }, t('recentRunning')),
                when ? React.createElement('span', null, '·') : null,
              )
              : null,
            when ? React.createElement('span', null, when) : null,
          ),
        ),
        React.createElement('span', { className: 'dr-thread-arrow' }, React.createElement(IconChevronRight, { size: 14 })),
      )
    }

    /** Read a small UI preference; storage can be unavailable in private modes. */
    function readPreference(key, fallback) {
      try {
        const value = localStorage.getItem(key)
        return value === null ? fallback : value
      } catch {
        return fallback
      }
    }

    /** Store a small UI preference without letting storage failures break the page. */
    function writePreference(key, value) {
      try {
        localStorage.setItem(key, value)
      } catch {
        // Preferences are best-effort; the page still works without them.
      }
    }

    /** The Deep research page. */
    function DeepResearchPage({ t, useSessions, useWorkspaces, startResearch, openSession }) {
      const [topic, setTopic] = useState('')
      const [focus, setFocus] = useState('')
      const [focusOpen, setFocusOpen] = useState(false)
      const [depth, setDepth] = useState(() => {
        const stored = readPreference('dsh-deep-research:depth', 'standard')
        return DEPTHS.includes(stored) ? stored : 'standard'
      })
      const [workspaceId, setWorkspaceId] = useState(() => readPreference('dsh-deep-research:workspace', ''))
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const bodyRef = useRef(null)
      const textareaRef = useRef(null)
      const focusInputRef = useRef(null)

      const workspaces = useWorkspaces(snapshot => snapshot.items) ?? []
      const sessionsById = useSessions(snapshot => snapshot.byId) ?? {}
      const sessionIds = useSessions(snapshot => snapshot.ids) ?? []

      const recent = useMemo(() => {
        const rows = []
        for (const id of sessionIds) {
          const row = sessionsById[id]
          if (row === undefined || row.blank || row.origin === 'subagent') continue
          const title = (typeof row.title === 'string' ? row.title : '') || (typeof row.displayTitle === 'string' ? row.displayTitle : '')
          if (!title.startsWith('Deep research') && !title.startsWith('深度研究')) continue
          rows.push(row)
        }
        rows.sort((left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0))
        return rows.slice(0, 8)
      }, [sessionIds, sessionsById])

      const effectiveWorkspace = workspaceId !== '' && workspaces.some(workspace => workspace.workspaceId === workspaceId)
        ? workspaceId
        : (workspaces.length > 0 ? workspaces[0].workspaceId : '')

      useEffect(() => {
        writePreference('dsh-deep-research:depth', depth)
      }, [depth])

      useEffect(() => {
        if (workspaceId !== '') writePreference('dsh-deep-research:workspace', workspaceId)
      }, [workspaceId])

      // The textarea grows with its draft between the hero floor and the cap.
      useEffect(() => {
        const element = textareaRef.current
        if (element === null) return
        element.style.height = 'auto'
        element.style.height = `${Math.min(Math.max(element.scrollHeight, 52), 220)}px`
      }, [topic])

      useEffect(() => {
        if (focusOpen) focusInputRef.current?.focus()
      }, [focusOpen])

      // Open with the caret in the composer on desktop; skip coarse pointers so
      // a phone does not pop its keyboard just because the panel opened.
      useEffect(() => {
        try {
          if (window.matchMedia('(pointer: fine)').matches) textareaRef.current?.focus()
        } catch {
          // matchMedia is unavailable in a non-browser preview; stay unfocused.
        }
      }, [])

      const submit = async () => {
        const value = topic.trim()
        if (value.length === 0 || busy) return
        setBusy(true)
        setError(null)
        try {
          await startResearch({
            topic: value,
            focus: focus.trim(),
            depth,
            workspaceId: effectiveWorkspace || undefined,
            depthLabel: t(`depth.${depth}`).toLowerCase() === depth ? depth : `${t(`depth.${depth}`)} (${depth})`,
          })
          setTopic('')
          setFocus('')
          setFocusOpen(false)
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause)
          setError(t('errorPrefix', { message }))
        } finally {
          setBusy(false)
        }
      }

      const newResearch = () => {
        if (busy) return
        setTopic('')
        setFocus('')
        setFocusOpen(false)
        setError(null)
        bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
        requestAnimationFrame(() => textareaRef.current?.focus())
      }

      const pickExample = example => {
        if (busy) return
        setTopic(example)
        setError(null)
        requestAnimationFrame(() => textareaRef.current?.focus())
      }

      const onKeyDown = event => {
        if (event.nativeEvent?.isComposing) return
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          void submit()
          return
        }
        if (event.key === 'Escape' && focusOpen) {
          event.preventDefault()
          setFocusOpen(false)
        }
      }

      return React.createElement(
        'div',
        { className: 'dr-page' },
        React.createElement('style', null, CSS),
        React.createElement(
          'header',
          { className: 'dr-topbar' },
          React.createElement(
            'div',
            { className: 'dr-brand' },
            React.createElement('span', { className: 'dr-brand-icon' }, React.createElement(PanelIcon, { size: 18, active: true })),
            React.createElement('span', { className: 'dr-brand-name' }, t('panel')),
          ),
          React.createElement(
            'button',
            {
              type: 'button',
              className: 'dr-new',
              onClick: newResearch,
              disabled: busy,
              title: t('newResearch'),
              'aria-label': t('newResearch'),
            },
            React.createElement(IconPlus, { size: 14 }),
            React.createElement('span', null, t('newResearch')),
          ),
        ),
        React.createElement(
          'div',
          { className: 'dr-body', ref: bodyRef },
          React.createElement(
            'div',
            { className: 'dr-wrap' },
            React.createElement(
              'section',
              { className: 'dr-hero', 'aria-labelledby': 'dr-hero-title' },
              React.createElement(
                'div',
                { className: 'dr-hero-headline' },
                React.createElement('span', { className: 'dr-hero-mark', 'aria-hidden': true }, React.createElement(PanelIcon, { size: 34 })),
                React.createElement('h1', { id: 'dr-hero-title', className: 'dr-hero-title-text' }, t('heroTitle')),
              ),
              React.createElement('p', { className: 'dr-hero-sub' }, t('heroSubtitle')),
            ),
            React.createElement(
              'div',
              { className: 'dr-compose' },
              error === null ? null : React.createElement('div', { className: 'dr-error', role: 'alert' }, error),
              React.createElement(
                'div',
                { className: 'dr-setup' },
                React.createElement(
                  'div',
                  { className: 'dr-workspace' },
                  React.createElement('span', { className: 'dr-workspace-icon' }, React.createElement(IconFolder, { size: 16 })),
                  workspaces.length > 0
                    ? React.createElement(
                      'select',
                      {
                        className: 'dr-select dr-workspace-select',
                        value: effectiveWorkspace,
                        disabled: busy,
                        'aria-label': t('workspaceLabel'),
                        title: t('workspaceLabel'),
                        onChange: event => setWorkspaceId(event.target.value),
                      },
                      ...workspaces.map(workspace => React.createElement(
                        'option',
                        { key: workspace.workspaceId, value: workspace.workspaceId },
                        workspace.title || workspace.path,
                      )),
                    )
                    : React.createElement('span', { className: 'dr-workspace-label' }, t('defaultWorkspace')),
                ),
                React.createElement(
                  'div',
                  { className: 'dr-depth', role: 'radiogroup', 'aria-label': t('depthLabel') },
                  ...DEPTHS.map(value => React.createElement(DepthChip, {
                    key: value,
                    value,
                    label: t(`depth.${value}`),
                    meta: t(`depthMeta.${value}`),
                    active: depth === value,
                    disabled: busy,
                    onSelect: setDepth,
                  })),
                ),
              ),
              React.createElement(
                'div',
                { className: 'dr-card' },
                React.createElement('textarea', {
                  ref: textareaRef,
                  className: 'dr-textarea',
                  value: topic,
                  rows: 1,
                  placeholder: t('heroPlaceholder'),
                  'aria-label': t('topicLabel'),
                  onChange: event => setTopic(event.target.value),
                  onKeyDown,
                  disabled: busy,
                }),
                focusOpen
                  ? React.createElement(
                    'div',
                    { className: 'dr-focus-row' },
                    React.createElement('input', {
                      ref: focusInputRef,
                      className: 'dr-focus-input',
                      type: 'text',
                      value: focus,
                      placeholder: t('focusPlaceholder'),
                      'aria-label': t('focusLabel'),
                      onChange: event => setFocus(event.target.value),
                      onKeyDown,
                      disabled: busy,
                    }),
                  )
                  : null,
                React.createElement(
                  'div',
                  { className: 'dr-toolbar' },
                  React.createElement(
                    'div',
                    { className: 'dr-toolbar-left' },
                    React.createElement(
                      'button',
                      {
                        type: 'button',
                        className: 'dr-focus-chip',
                        'aria-pressed': focusOpen,
                        onClick: () => setFocusOpen(open => !open),
                        disabled: busy,
                      },
                      React.createElement(IconPlus, { size: 12 }),
                      React.createElement('span', null, t('focusChip')),
                    ),
                  ),
                  React.createElement(
                    'div',
                    { className: 'dr-toolbar-right' },
                    React.createElement(
                      'button',
                      {
                        type: 'button',
                        className: 'dr-send',
                        onClick: () => void submit(),
                        disabled: busy || topic.trim().length === 0,
                        'aria-label': busy ? t('starting') : t('start'),
                        title: busy ? t('starting') : t('start'),
                        'aria-busy': busy,
                      },
                      busy
                        ? React.createElement('span', { className: 'dr-spinner', 'aria-hidden': true })
                        : React.createElement(IconSend, { size: 16 }),
                    ),
                  ),
                ),
              ),
              React.createElement(
                'div',
                { className: 'dr-suggestions', role: 'group', 'aria-label': t('examplesLabel') },
                ...[t('example1'), t('example2'), t('example3')].map((example, index) => React.createElement(
                  'button',
                  {
                    key: `example-${index}`,
                    type: 'button',
                    className: 'dr-suggestion',
                    disabled: busy,
                    onClick: () => pickExample(example),
                  },
                  example,
                )),
              ),
            ),
            recent.length === 0
              ? null
              : React.createElement(
                'section',
                { className: 'dr-recent', 'aria-label': t('recentTitle') },
                React.createElement(
                  'div',
                  { className: 'dr-recent-head' },
                  React.createElement('h2', { className: 'dr-recent-title' }, t('recentTitle')),
                  React.createElement('span', { className: 'dr-recent-count' }, String(recent.length)),
                ),
                React.createElement(
                  'div',
                  { className: 'dr-thread-list' },
                  ...recent.map(row => React.createElement(ThreadRow, {
                    key: row.id,
                    row,
                    t,
                    onOpen: openSession,
                  })),
                ),
              ),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.session', 'sessions', 'uiWorkspace', 'layout'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 'deep-research: locale')

        const startResearch = async ({ topic, focus, depth, workspaceId, depthLabel }) => {
          const sessionId = await ctx.sessions.create(workspaceId === undefined ? {} : { workspaceId })
          const shortTopic = topic.length > 110 ? `${topic.slice(0, 107)}…` : topic
          try {
            const renamed = await ctx.remote.session.rename({
              sessionId,
              title: `${t('sessionTitlePrefix')}${shortTopic.replace(/\s+/g, ' ').trim()}`,
            })
            if (!renamed.ok) console.warn('[deep-research] could not pin the session title:', renamed.error?.code, renamed.error?.message)
          } catch (error) {
            // A failed rename must not block the research itself.
            console.warn('[deep-research] session rename threw:', error)
          }
          const focusLine = typeof focus === 'string' && focus.length > 0 ? `${t('focusLine', { focus })}\n\n` : ''
          const parts = [{ type: 'text', text: t('brief', { topic, depth: depthLabel ?? depth, focusLine }) }]
          let clientTimeZone
          try {
            clientTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
          } catch {
            clientTimeZone = undefined
          }
          const result = await ctx.remote.session.prompt({
            requestId: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `research-${Date.now()}-${Math.random().toString(16).slice(2)}`,
            sessionId,
            mode: 'queue',
            content: parts,
            ...(clientTimeZone === undefined ? {} : { clientTimeZone }),
          })
          if (!result.ok) {
            throw new Error(result.error?.message ?? result.error?.code ?? 'the Host rejected the research prompt')
          }
          try {
            await ctx.sessions.refresh()
          } catch {
            // The list refreshes on its own events; a failed eager refresh is harmless.
          }
          try {
            ctx.layout.selectPanel(null)
          } catch {
            // The workspace navigation below usually selects the conversation already.
          }
          ctx.uiWorkspace.openSession(sessionId)
          return sessionId
        }

        const openSession = sessionId => {
          try {
            ctx.layout.selectPanel(null)
          } catch {
            // Non-fatal; the session surface still takes over in normal compositions.
          }
          ctx.uiWorkspace.openSession(sessionId)
        }

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ startResearch, openSession }),
        }, DeepResearchPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          locale: NS,
          label: () => t('panel'),
        }, PanelIcon))
      },
    }
  },
})
