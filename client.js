/**
 * Deep research browser half.
 *
 * Registers a root-scoped "Deep research" main panel and its sidebar entry.
 * The page is a launcher and a small library: it creates a real session,
 * pins its title to `Deep research: …`, submits a short research brief, and
 * navigates to that session. Past runs are read back from the session list by
 * the same title prefix. All view state is component-local; the only shared
 * service is the Client session controller.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-deep-research',
  factory(require) {
    const React = require('react')
    const { useState, useMemo } = React

    const NS = 'deep-research'
    const PANEL_ID = 'deep-research'

    const EN = {
      panel: 'Deep research',
      eyebrow: 'Research mode',
      title: 'Deep research',
      subtitle: 'Plan, browse, cross-check, and write a cited report — autonomously.',
      sessionTitlePrefix: 'Deep research: ',
      topicLabel: 'Research topic',
      topicPlaceholder: 'What should the report investigate? Be specific about scope, period, or region.',
      focusLabel: 'Focus (optional)',
      focusPlaceholder: 'Questions to answer, constraints, or sources to prioritize',
      focusLine: 'Focus and constraints: {focus}',
      examplesLabel: 'Try',
      example1: 'The state of solid-state battery commercialization in 2026',
      example2: 'How AI coding agents are changing software engineering teams',
      example3: 'What the evidence says about GLP-1 drugs beyond weight loss',
      depthLabel: 'Depth',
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
      startHint: 'Creates a new session and starts it right away.',
      errorPrefix: 'Could not start the research: {message}',
      recentTitle: 'Recent research',
      recentEmpty: 'No research yet. Your first run will be listed here.',
      recentOpen: 'Open research session: {title}',
      recentRunning: 'Running',
      recentOpenLabel: 'Open',
      howTitle: 'How a run works',
      'how.plan.title': 'Plan',
      'how.plan.body': 'Picks distinct angles and a source target for the chosen depth.',
      'how.gather.title': 'Gather',
      'how.gather.body': 'Searches several queries per round, fetches the best pages, extracts the relevant passages.',
      'how.verify.title': 'Verify',
      'how.verify.body': 'Cross-checks key claims against independent sources and records conflicts and uncertainty.',
      'how.write.title': 'Write',
      'how.write.body': 'Writes a long-form Markdown report with linked [S#] citations and saves it to the workspace.',
      footer: 'Reports are saved under research/ in the workspace. Open the report from the final chat message.',
      brief: `Deep research: {topic}

Depth: {depth}.

{focusLine}Run the full deep-research protocol and save the finished report:
1. Call research_start with this topic and depth.
2. Plan distinct angles, then call research_gather for each round. Read every dossier and choose the next queries from the gaps. Aim for the depth's source target.
3. Cross-check the most important claims against a second independent source; prefer primary sources. Do not invent sources, quotes, dates, or numbers.
4. Write the complete report in the language of the topic above and call research_save. Cite every factual claim with [S#].
5. Finish with a short summary of key findings, caveats, and the report path.`,
    }

    const ZH = {
      panel: '深度研究',
      eyebrow: '研究模式',
      title: '深度研究',
      subtitle: '自主规划、检索、交叉验证，并写出一份带引用的报告。',
      sessionTitlePrefix: '深度研究：',
      topicLabel: '研究主题',
      topicPlaceholder: '报告要研究什么？尽量写清范围、时间或地区。',
      focusLabel: '重点（可选）',
      focusPlaceholder: '必须回答的问题、约束条件，或希望优先使用的来源',
      focusLine: '重点与约束：{focus}',
      examplesLabel: '试试',
      example1: '2026 年固态电池商业化的真实现状',
      example2: 'AI 编程代理正在如何改变软件工程团队',
      example3: 'GLP-1 药物减重之外的证据到底如何',
      depthLabel: '深度',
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
      startHint: '会新建一个会话并立即开始执行。',
      errorPrefix: '无法启动研究：{message}',
      recentTitle: '最近的研究',
      recentEmpty: '还没有研究记录。第一次运行后会出现在这里。',
      recentOpen: '打开研究会话：{title}',
      recentRunning: '进行中',
      recentOpenLabel: '打开',
      howTitle: '一次研究如何完成',
      'how.plan.title': '规划',
      'how.plan.body': '按所选深度确定检索角度与来源数量目标。',
      'how.gather.title': '收集',
      'how.gather.body': '每轮并行检索多个查询，抓取最有价值的页面并抽取相关段落。',
      'how.verify.title': '验证',
      'how.verify.body': '用独立来源交叉核对关键结论，并记录冲突与不确定性。',
      'how.write.title': '撰写',
      'how.write.body': '写出带 [S#] 链接引用的长篇 Markdown 报告并保存到工作区。',
      footer: '报告保存在工作区的 research/ 目录；可在对话最后一条消息中打开。',
      brief: `深度研究：{topic}

深度：{depth}。

{focusLine}执行完整的深度研究流程，并保存最终报告：
1. 调用 research_start，传入该主题与深度。
2. 规划不同角度的检索，然后为每一轮调用 research_gather。阅读每轮材料，根据缺口选择下一轮查询，尽量达到该深度的来源目标。
3. 对关键结论用第二个独立来源交叉验证，优先采用一手来源。不得编造来源、引文、日期或数字。
4. 用主题所使用的语言撰写完整报告，并调用 research_save 保存；每个事实性论断都用 [S#] 标注引用。
5. 最后给出简短总结：关键发现、局限与报告路径。`,
    }

    const CSS = `
.dr-page{height:100%;overflow-y:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);}
.dr-shell{max-width:900px;margin:0 auto;padding:36px 28px 80px;box-sizing:border-box;}
.dr-head{display:flex;align-items:flex-start;gap:16px;margin-bottom:24px;}
.dr-mark{flex:none;width:44px;height:44px;border-radius:var(--dsw-radius-xl,12px);background:var(--dsw-alias-bg-layer-2);display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-brand-primary,#3b5bdb);}
.dr-head-text{min-width:0;}
.dr-eyebrow{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary);margin:0 0 6px;font-weight:600;}
.dr-title{margin:0 0 6px;font-size:28px;line-height:1.2;font-weight:600;letter-spacing:-.01em;}
.dr-subtitle{margin:0;font-size:14px;line-height:1.55;color:var(--dsw-alias-label-secondary);max-width:64ch;}
.dr-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xl,12px);padding:22px;box-shadow:none;}
.dr-label{display:block;font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary);margin:0 0 8px;}
.dr-textarea{display:block;width:100%;box-sizing:border-box;min-height:92px;resize:vertical;padding:12px 14px;font:inherit;font-size:15px;line-height:1.5;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);outline:none;transition:border-color .15s ease;}
.dr-textarea::placeholder{color:var(--dsw-alias-label-tertiary);}
.dr-textarea:focus{border-color:var(--dsw-alias-brand-primary,#3b5bdb);}
.dr-input{display:block;width:100%;box-sizing:border-box;padding:9px 12px;font:inherit;font-size:13.5px;line-height:1.4;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);outline:none;transition:border-color .15s ease;}
.dr-input::placeholder{color:var(--dsw-alias-label-tertiary);}
.dr-input:focus{border-color:var(--dsw-alias-brand-primary,#3b5bdb);}
.dr-focus{margin-top:14px;}
.dr-examples{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:10px 0 0;}
.dr-examples-label{font-size:12px;color:var(--dsw-alias-label-tertiary);margin-right:2px;}
.dr-chip{appearance:none;border:1px solid transparent;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;line-height:1.3;padding:5px 10px;border-radius:999px;cursor:pointer;text-align:left;max-width:100%;}
.dr-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);}
.dr-grid{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:18px;margin-top:20px;}
.dr-field{min-width:0;}
.dr-seg{display:flex;gap:6px;flex-wrap:wrap;}
.dr-option{appearance:none;font:inherit;cursor:pointer;text-align:left;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);border-radius:var(--dsw-radius-md,8px);padding:8px 12px;min-width:88px;color:var(--dsw-alias-label-secondary);}
.dr-option:hover{background:var(--dsw-alias-interactive-bg-hover);}
.dr-option[aria-checked='true']{border-color:var(--dsw-alias-brand-primary,#3b5bdb);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary,#3b5bdb);}
.dr-option-title{display:block;font-size:13.5px;font-weight:600;line-height:1.3;}
.dr-option-meta{display:block;font-size:11.5px;color:var(--dsw-alias-label-tertiary);margin-top:2px;white-space:nowrap;}
.dr-select{width:100%;box-sizing:border-box;font:inherit;font-size:14px;padding:9px 10px;border-radius:var(--dsw-radius-md,8px);border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);outline:none;}
.dr-select:focus{border-color:var(--dsw-alias-brand-primary,#3b5bdb);}
.dr-actions{display:flex;align-items:center;gap:14px;margin-top:22px;flex-wrap:wrap;}
.dr-primary{appearance:none;border:none;cursor:pointer;font:inherit;font-size:14px;font-weight:600;line-height:1;padding:11px 20px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-button-primary-fill,#3b5bdb);color:var(--dsw-alias-label-primary-foreground,#fff);}
.dr-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,#2f4bc0);}
.dr-primary:disabled{opacity:.5;cursor:default;}
.dr-hint{font-size:12.5px;color:var(--dsw-alias-label-tertiary);}
.dr-error{margin-top:14px;font-size:13px;line-height:1.5;color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-state-error-primary);border-radius:var(--dsw-radius-md,8px);padding:10px 12px;white-space:pre-wrap;}
.dr-section{margin-top:34px;}
.dr-section-title{margin:0 0 12px;font-size:16px;font-weight:600;letter-spacing:-.005em;}
.dr-list{display:flex;flex-direction:column;gap:6px;}
.dr-row{appearance:none;display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;text-align:left;font:inherit;cursor:pointer;padding:11px 14px;border-radius:var(--dsw-radius-md,8px);border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}
.dr-row:hover{background:var(--dsw-alias-interactive-bg-hover);}
.dr-row-main{min-width:0;flex:1;}
.dr-row-title{display:block;font-size:13.5px;font-weight:500;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.dr-row-meta{display:block;font-size:11.5px;color:var(--dsw-alias-label-tertiary);margin-top:2px;}
.dr-pill{flex:none;font-size:11px;font-weight:600;line-height:1;padding:4px 8px;border-radius:999px;color:var(--dsw-alias-state-success-primary);border:1px solid var(--dsw-alias-state-success-primary);}
.dr-row-open{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary);}
.dr-empty{font-size:13px;line-height:1.6;color:var(--dsw-alias-label-tertiary);padding:14px 16px;border:1px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);}
.dr-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;}
.dr-step{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:var(--dsw-radius-md,8px);padding:14px;}
.dr-step-n{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);font-size:11.5px;font-weight:600;margin-bottom:8px;}
.dr-step-title{font-size:13.5px;font-weight:600;margin:0 0 4px;}
.dr-step-body{font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-tertiary);margin:0;}
.dr-footer{margin-top:26px;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary);}
@media (max-width:760px){
  .dr-shell{padding:22px 20px 64px;}
  .dr-grid{grid-template-columns:minmax(0,1fr);}
  .dr-steps{grid-template-columns:repeat(2,minmax(0,1fr));}
  .dr-title{font-size:23px;}
}
@media (max-width:460px){
  .dr-steps{grid-template-columns:minmax(0,1fr);}
  .dr-head{gap:12px;}
  .dr-mark{width:38px;height:38px;}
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
          stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
        }),
        React.createElement('path', { d: 'M20.9 4.75v4.35h4.35', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
        React.createElement('path', { d: 'M12.35 11.2h7.3M12.35 14.8h7.3M12.35 18.4h4.3', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', opacity: 0.55 }),
        React.createElement('circle', { cx: 23.15, cy: 23.15, r: 5.6, stroke: 'currentColor', strokeWidth: 1.9 }),
        React.createElement('path', { d: 'm27.2 27.2 3.2 3.2', stroke: 'currentColor', strokeWidth: 2.3, strokeLinecap: 'round' }),
        React.createElement('path', { d: 'M23.15 19.9v3.25l2.5 1.45', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', opacity: 0.7 }),
      )
    }

    /** Decorative mark used at the page head. */
    function PageMark() {
      return React.createElement('div', { className: 'dr-mark' }, React.createElement(PanelIcon, { size: 28, active: true }))
    }

    /** One depth choice. */
    function DepthOption({ value, label, meta, active, onSelect }) {
      return React.createElement(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': active,
          className: 'dr-option',
          onClick: () => onSelect(value),
        },
        React.createElement('span', { className: 'dr-option-title' }, label),
        React.createElement('span', { className: 'dr-option-meta' }, meta),
      )
    }

    /** One recent research session row. */
    function RecentRow({ row, t, onOpen }) {
      const title = row.displayTitle || row.title || row.id
      return React.createElement(
        'button',
        {
          type: 'button',
          className: 'dr-row',
          onClick: () => onOpen(row.id),
          'aria-label': t('recentOpen', { title }),
        },
        React.createElement(
          'span',
          { className: 'dr-row-main' },
          React.createElement('span', { className: 'dr-row-title' }, title),
          React.createElement('span', { className: 'dr-row-meta' }, row.updatedAt ? new Date(row.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''),
        ),
        row.running ? React.createElement('span', { className: 'dr-pill' }, t('recentRunning')) : null,
        React.createElement('span', { className: 'dr-row-open' }, t('recentOpenLabel')),
      )
    }

    /** One "how a run works" cell. */
    function Step({ index, title, body }) {
      return React.createElement(
        'div',
        { className: 'dr-step' },
        React.createElement('div', { className: 'dr-step-n' }, String(index)),
        React.createElement('p', { className: 'dr-step-title' }, title),
        React.createElement('p', { className: 'dr-step-body' }, body),
      )
    }

    /** The Deep research page. */
    function DeepResearchPage({ t, useSessions, useWorkspaces, startResearch, openSession }) {
      const [topic, setTopic] = useState('')
      const [focus, setFocus] = useState('')
      const [depth, setDepth] = useState('standard')
      const [workspaceId, setWorkspaceId] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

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

      const effectiveWorkspace = workspaceId || (workspaces.length > 0 ? workspaces[0].workspaceId : '')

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
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause)
          setError(t('errorPrefix', { message }))
        } finally {
          setBusy(false)
        }
      }

      const onKeyDown = event => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          void submit()
        }
      }

      const examples = [t('example1'), t('example2'), t('example3')]

      return React.createElement(
        'div',
        { className: 'dr-page' },
        React.createElement('style', null, CSS),
        React.createElement(
          'div',
          { className: 'dr-shell' },
          React.createElement(
            'header',
            { className: 'dr-head' },
            React.createElement(PageMark),
            React.createElement(
              'div',
              { className: 'dr-head-text' },
              React.createElement('p', { className: 'dr-eyebrow' }, t('eyebrow')),
              React.createElement('h1', { className: 'dr-title' }, t('title')),
              React.createElement('p', { className: 'dr-subtitle' }, t('subtitle')),
            ),
          ),
          React.createElement(
            'section',
            { className: 'dr-card', 'aria-label': t('title') },
            React.createElement('label', { className: 'dr-label', htmlFor: 'dr-topic' }, t('topicLabel')),
            React.createElement('textarea', {
              id: 'dr-topic',
              className: 'dr-textarea',
              value: topic,
              rows: 3,
              placeholder: t('topicPlaceholder'),
              onChange: event => setTopic(event.target.value),
              onKeyDown,
              disabled: busy,
            }),
            React.createElement(
              'div',
              { className: 'dr-examples' },
              React.createElement('span', { className: 'dr-examples-label' }, t('examplesLabel')),
              ...examples.map((example, index) => React.createElement(
                'button',
                {
                  key: `example-${index}`,
                  type: 'button',
                  className: 'dr-chip',
                  disabled: busy,
                  onClick: () => setTopic(example),
                },
                example,
              )),
            ),
            React.createElement(
              'div',
              { className: 'dr-focus' },
              React.createElement('label', { className: 'dr-label', htmlFor: 'dr-focus' }, t('focusLabel')),
              React.createElement('input', {
                id: 'dr-focus',
                className: 'dr-input',
                type: 'text',
                value: focus,
                placeholder: t('focusPlaceholder'),
                onChange: event => setFocus(event.target.value),
                onKeyDown,
                disabled: busy,
              }),
            ),
            React.createElement(
              'div',
              { className: 'dr-grid' },
              React.createElement(
                'div',
                { className: 'dr-field' },
                React.createElement('span', { className: 'dr-label', id: 'dr-depth-label' }, t('depthLabel')),
                React.createElement(
                  'div',
                  { className: 'dr-seg', role: 'radiogroup', 'aria-labelledby': 'dr-depth-label' },
                  ...['quick', 'standard', 'deep'].map(value => React.createElement(DepthOption, {
                    key: value,
                    value,
                    label: t(`depth.${value}`),
                    meta: t(`depthMeta.${value}`),
                    active: depth === value,
                    onSelect: setDepth,
                  })),
                ),
              ),
              React.createElement(
                'div',
                { className: 'dr-field' },
                React.createElement('label', { className: 'dr-label', htmlFor: 'dr-workspace' }, t('workspaceLabel')),
                React.createElement(
                  'select',
                  {
                    id: 'dr-workspace',
                    className: 'dr-select',
                    value: effectiveWorkspace,
                    disabled: busy || workspaces.length === 0,
                    onChange: event => setWorkspaceId(event.target.value),
                  },
                  ...workspaces.map(workspace => React.createElement(
                    'option',
                    { key: workspace.workspaceId, value: workspace.workspaceId },
                    workspace.title ? `${workspace.title} — ${workspace.path}` : workspace.path,
                  )),
                  workspaces.length === 0 ? React.createElement('option', { value: '' }, t('defaultWorkspace')) : null,
                ),
              ),
            ),
            React.createElement(
              'div',
              { className: 'dr-actions' },
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'dr-primary',
                  disabled: busy || topic.trim().length === 0,
                  onClick: () => void submit(),
                },
                busy ? t('starting') : t('start'),
              ),
              React.createElement('span', { className: 'dr-hint' }, t('startHint')),
            ),
            error === null ? null : React.createElement('div', { className: 'dr-error', role: 'alert' }, error),
          ),
          React.createElement(
            'section',
            { className: 'dr-section', 'aria-label': t('recentTitle') },
            React.createElement('h2', { className: 'dr-section-title' }, t('recentTitle')),
            recent.length === 0
              ? React.createElement('div', { className: 'dr-empty' }, t('recentEmpty'))
              : React.createElement(
                'div',
                { className: 'dr-list' },
                ...recent.map(row => React.createElement(RecentRow, {
                  key: row.id,
                  row,
                  t,
                  onOpen: openSession,
                })),
              ),
          ),
          React.createElement(
            'section',
            { className: 'dr-section', 'aria-label': t('howTitle') },
            React.createElement('h2', { className: 'dr-section-title' }, t('howTitle')),
            React.createElement(
              'div',
              { className: 'dr-steps' },
              React.createElement(Step, { index: 1, title: t('how.plan.title'), body: t('how.plan.body') }),
              React.createElement(Step, { index: 2, title: t('how.gather.title'), body: t('how.gather.body') }),
              React.createElement(Step, { index: 3, title: t('how.verify.title'), body: t('how.verify.body') }),
              React.createElement(Step, { index: 4, title: t('how.write.title'), body: t('how.write.body') }),
            ),
          ),
          React.createElement('p', { className: 'dr-footer' }, t('footer')),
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
